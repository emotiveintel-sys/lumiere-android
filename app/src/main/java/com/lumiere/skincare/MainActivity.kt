package com.lumiere.skincare

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Base64
import android.webkit.*
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.Collections
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import com.google.android.gms.auth.api.signin.GoogleSignIn
import com.google.android.gms.auth.api.signin.GoogleSignInClient
import com.google.android.gms.auth.api.signin.GoogleSignInOptions
import com.google.android.gms.common.api.ApiException
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.firestore.FirebaseFirestore
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class MainActivity : ComponentActivity() {

    private lateinit var webView: WebView
    private lateinit var photosDir: File
    private var topInsetDp = 38
    private var bottomInsetDp = 20
    private var firebaseReady = false
    private var googleSignInClient: GoogleSignInClient? = null
    private var filePathCallback: ValueCallback<Array<Uri>>? = null

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { _ -> }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        val result = if (uri != null) arrayOf(uri) else null
        filePathCallback?.onReceiveValue(result)
        filePathCallback = null
    }

    private val googleSignInLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val task = GoogleSignIn.getSignedInAccountFromIntent(result.data)
        try {
            val account = task.getResult(ApiException::class.java)
            val idToken = account.idToken
            if (idToken != null && firebaseReady) {
                val credential = GoogleAuthProvider.getCredential(idToken, null)
                FirebaseAuth.getInstance().signInWithCredential(credential)
                    .addOnSuccessListener { authResult ->
                        val user = authResult.user
                        notifyWebAuthChanged(user?.displayName, user?.email, user?.photoUrl?.toString())
                        pullCloudState()
                    }
                    .addOnFailureListener { e ->
                        sendWebToast("Sign-In Failed", e.message ?: "Could not authenticate.")
                    }
            } else {
                sendWebToast("Firebase Config Needed", "Ensure google-services.json is configured in app/.")
            }
        } catch (e: Exception) {
            sendWebToast("Google Sign-In", "Sign-in cancelled or SHA-1 mismatch.")
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        val insetsController = WindowCompat.getInsetsController(window, window.decorView)
        insetsController.isAppearanceLightStatusBars = true
        insetsController.isAppearanceLightNavigationBars = true

        photosDir = File(filesDir, "mirror_photos").apply { if (!exists()) mkdirs() }
        ConciergeScheduler.scheduleFromPrefs(this)
        initFirebaseIfConfigured()
        requestAppPermissions()

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#F5F6F8"))
            overScrollMode = WebView.OVER_SCROLL_NEVER
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                mediaPlaybackRequiresUserGesture = false
                allowFileAccess = true
                allowContentAccess = true
                useWideViewPort = true
                loadWithOverviewMode = true
                cacheMode = WebSettings.LOAD_DEFAULT
                mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            }
        }

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .addPathHandler("/photos/", WebViewAssetLoader.InternalStoragePathHandler(this, photosDir))
            .build()

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                pushInsetsToWeb()
                if (firebaseReady) {
                    val user = FirebaseAuth.getInstance().currentUser
                    if (user != null) {
                        notifyWebAuthChanged(user.displayName, user.email, user.photoUrl?.toString())
                    }
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread { request.grant(request.resources) }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback
                val accept = fileChooserParams?.acceptTypes?.firstOrNull()?.takeIf { it.isNotBlank() } ?: "image/*"
                fileChooserLauncher.launch(accept)
                return true
            }
        }

        webView.addJavascriptInterface(AndroidBridge(this), "AndroidBridge")
        setContentView(webView)

        ViewCompat.setOnApplyWindowInsetsListener(webView) { _, windowInsets ->
            val insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            val density = resources.displayMetrics.density
            topInsetDp = (insets.top / density).toInt().coerceAtLeast(32)
            bottomInsetDp = (insets.bottom / density).toInt().coerceAtLeast(16)
            pushInsetsToWeb()
            windowInsets
        }

        webView.loadUrl("https://appassets.androidplatform.net/assets/index.html")
    }

    private fun initFirebaseIfConfigured() {
        try {
            if (FirebaseApp.getApps(this).isNotEmpty()) {
                firebaseReady = true
                val webClientIdRes = resources.getIdentifier("default_web_client_id", "string", packageName)
                if (webClientIdRes != 0) {
                    val gso = GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                        .requestIdToken(getString(webClientIdRes))
                        .requestEmail()
                        .build()
                    googleSignInClient = GoogleSignIn.getClient(this, gso)
                }
            }
        } catch (_: Exception) {
            firebaseReady = false
        }
    }

    private fun pushInsetsToWeb() {
        webView.post {
            webView.evaluateJavascript(
                "document.documentElement.style.setProperty('--sat', '${topInsetDp}px');" +
                "document.documentElement.style.setProperty('--sab', '${bottomInsetDp}px');",
                null
            )
        }
    }

    private fun notifyWebAuthChanged(name: String?, email: String?, photo: String?) {
        val obj = JSONObject().apply {
            put("signedIn", email != null)
            put("name", name ?: "")
            put("email", email ?: "")
            put("photo", photo ?: "")
        }
        webView.post {
            webView.evaluateJavascript("window.onNativeAuthState && window.onNativeAuthState(${JSONObject.quote(obj.toString())});", null)
        }
    }

    private fun sendWebToast(title: String, body: String) {
        webView.post {
            webView.evaluateJavascript("window.showToast && window.showToast(${JSONObject.quote(title)}, ${JSONObject.quote(body)});", null)
        }
    }

    private fun pullCloudState() {
        if (!firebaseReady) return
        val uid = FirebaseAuth.getInstance().currentUser?.uid ?: return
        FirebaseFirestore.getInstance().collection("users").document(uid).get()
            .addOnSuccessListener { doc ->
                val jsonState = doc.getString("stateJson")
                if (!jsonState.isNullOrEmpty()) {
                    webView.post {
                        webView.evaluateJavascript("window.onCloudStatePulled && window.onCloudStatePulled(${JSONObject.quote(jsonState)});", null)
                    }
                } else {
                    sendWebToast("Google Connected", "Your progress will now sync automatically.")
                }
            }
    }

    private fun requestAppPermissions() {
        val needed = mutableListOf<String>()
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.CAMERA)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (needed.isNotEmpty()) permissionLauncher.launch(needed.toTypedArray())
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        webView.evaluateJavascript("window.handleAndroidBack && window.handleAndroidBack()") { result ->
            if (result != "true") {
                runOnUiThread { super.onBackPressed() }
            }
        }
    }

    inner class AndroidBridge(private val context: Context) {
        @JavascriptInterface
        fun haptic(type: String) {
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
                vm.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
            }
            if (!vibrator.hasVibrator()) return
            when (type) {
                "tick" -> vibrator.vibrate(VibrationEffect.createOneShot(8, 50))
                "light" -> vibrator.vibrate(VibrationEffect.createOneShot(12, 70))
                "medium" -> vibrator.vibrate(VibrationEffect.createOneShot(24, 140))
                "success" -> vibrator.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 18, 40, 32), intArrayOf(0, 110, 0, 210), -1))
                else -> vibrator.vibrate(VibrationEffect.createOneShot(14, 90))
            }
        }

        @JavascriptInterface
        fun markRitualLogged() {
            ConciergeScheduler.markRitualLogged(context, null)
        }

        @JavascriptInterface
        fun markRitualPhaseLogged(period: String) {
            ConciergeScheduler.markRitualLogged(context, period)
        }

        @JavascriptInterface
        fun updateReminders(remindersJson: String) {
            ConciergeScheduler.updateReminders(context, remindersJson)
        }

        @JavascriptInterface
        fun requestCameraPermission() {
            runOnUiThread { requestAppPermissions() }
        }

        @JavascriptInterface
        fun saveNativePhoto(base64DataUrl: String): String {
            return try {
                val pureBase64 = base64DataUrl.substringAfter(",")
                val bytes = Base64.decode(pureBase64, Base64.DEFAULT)
                val ts = System.currentTimeMillis()
                val fileName = "skin_$ts.jpg"
                val file = File(photosDir, fileName)
                file.writeBytes(bytes)
                "https://appassets.androidplatform.net/photos/$fileName"
            } catch (e: Exception) {
                ""
            }
        }

        @JavascriptInterface
        fun listNativePhotos(): String {
            val arr = JSONArray()
            val files = photosDir.listFiles { f -> f.name.endsWith(".jpg") }?.sortedBy { it.lastModified() } ?: emptyList()
            val fmt = SimpleDateFormat("d MMM", Locale.getDefault())
            for (f in files) {
                val ts = f.name.removePrefix("skin_").removeSuffix(".jpg").toLongOrNull() ?: f.lastModified()
                val obj = JSONObject().apply {
                    put("id", f.name)
                    put("ts", ts)
                    put("label", fmt.format(Date(ts)))
                    put("url", "https://appassets.androidplatform.net/photos/${f.name}")
                }
                arr.put(obj)
            }
            return arr.toString()
        }

        @JavascriptInterface
        fun deleteNativePhoto(fileName: String): Boolean {
            val f = File(photosDir, fileName)
            return if (f.exists()) f.delete() else false
        }

        @JavascriptInterface
        fun clearAllNativePhotos() {
            photosDir.listFiles()?.forEach { it.delete() }
        }

        @JavascriptInterface
        fun startGoogleSignIn() {
            runOnUiThread {
                val client = googleSignInClient
                if (firebaseReady && client != null) {
                    googleSignInLauncher.launch(client.signInIntent)
                } else {
                    sendWebToast("Firebase Config Needed", "Ensure google-services.json is inside app/.")
                }
            }
        }

        @JavascriptInterface
        fun signOutGoogle() {
            runOnUiThread {
                if (firebaseReady) {
                    FirebaseAuth.getInstance().signOut()
                    googleSignInClient?.signOut()
                }
                notifyWebAuthChanged(null, null, null)
                sendWebToast("Logged Out", "Your progress is saved on your Google account.")
            }
        }

        @JavascriptInterface
        fun deleteGoogleAccount() {
            runOnUiThread {
                clearAllNativePhotos()
                if (firebaseReady) {
                    val user = FirebaseAuth.getInstance().currentUser
                    val uid = user?.uid
                    if (uid != null) {
                        FirebaseFirestore.getInstance().collection("users").document(uid).delete()
                            .addOnCompleteListener {
                                user.delete().addOnCompleteListener {
                                    FirebaseAuth.getInstance().signOut()
                                    googleSignInClient?.revokeAccess()
                                    googleSignInClient?.signOut()
                                    notifyWebAuthChanged(null, null, null)
                                    webView.post {
                                        webView.evaluateJavascript("window.onAccountDeleted && window.onAccountDeleted();", null)
                                    }
                                }
                            }
                        return@runOnUiThread
                    }
                }
                notifyWebAuthChanged(null, null, null)
                webView.post {
                    webView.evaluateJavascript("window.onAccountDeleted && window.onAccountDeleted();", null)
                }
            }
        }


        private val searchExecutor = Executors.newCachedThreadPool()

        @JavascriptInterface
        fun searchOnlineProducts(query: String, category: String, reqId: String) {
            searchExecutor.execute {
                val results = Collections.synchronizedList(mutableListOf<JSONObject>())
                val cleanQ = query.trim()
                val lowerQ = cleanQ.lowercase()
                val cat = category.trim().lowercase()

                data class ShopSource(val brand: String, val host: String, val keys: List<String>)
                val shopifyStores = listOf(
                    ShopSource("Minimalist", "beminimalist.co", listOf("minimalist", "beminimalist")),
                    ShopSource("Pilgrim", "discoverpilgrim.com", listOf("pilgrim")),
                    ShopSource("Dot & Key", "www.dotandkey.com", listOf("dot & key", "dot and key", "dotandkey", "dot")),
                    ShopSource("Plum", "plumgoodness.com", listOf("plum")),
                    ShopSource("Re'equil", "www.reequil.com", listOf("reequil", "re'equil")),
                    ShopSource("Deconstruct", "thedeconstruct.in", listOf("deconstruct")),
                    ShopSource("Foxtale", "foxtale.in", listOf("foxtale")),
                    ShopSource("Conscious Chemist", "consciouschemist.com", listOf("conscious chemist", "conscious"))
                )

                val tasks = mutableListOf<Runnable>()

                if (cleanQ.isEmpty()) {
                    // Popular default view: pull live bestsellers from Minimalist + Dot & Key + Pilgrim
                    val catTerm = if (cat.isNotEmpty() && cat != "popular" && cat != "all") cat else ""
                    val defaultStores = listOf(shopifyStores[0], shopifyStores[2], shopifyStores[1], shopifyStores[4])
                    for (st in defaultStores) {
                        tasks.add(Runnable {
                            if (catTerm.isNotEmpty()) {
                                fetchShopifySuggest(st.host, st.brand, catTerm, 8, results)
                            } else {
                                fetchShopifyProducts(st.host, st.brand, 8, results)
                            }
                        })
                    }
                } else {
                    val matchedStore = shopifyStores.firstOrNull { st -> st.keys.any { lowerQ.contains(it) } }
                    if (matchedStore != null) {
                        val stripped = matchedStore.keys.fold(lowerQ) { acc, k -> acc.replace(k, "") }.trim()
                        val searchWord = if (stripped.length >= 2) stripped else if (cat != "popular" && cat != "all" && cat.isNotEmpty()) cat else ""
                        tasks.add(Runnable {
                            if (searchWord.isEmpty()) {
                                fetchShopifyProducts(matchedStore.host, matchedStore.brand, 20, results)
                            } else {
                                fetchShopifySuggest(matchedStore.host, matchedStore.brand, searchWord, 16, results)
                            }
                        })
                        tasks.add(Runnable {
                            fetchOpenBeautyFacts(cleanQ, 10, results)
                        })
                    } else {
                        // General search: query top Indian skincare Shopify stores + Open Beauty Facts (Cetaphil, Simple, CeraVe, Cosrx, etc.)
                        val obfQuery = if (cat.isNotEmpty() && cat != "popular" && cat != "all" && !lowerQ.contains(cat)) "$cleanQ $cat" else cleanQ
                        tasks.add(Runnable { fetchOpenBeautyFacts(obfQuery, 20, results) })
                        val genericStores = listOf(shopifyStores[0], shopifyStores[2], shopifyStores[1], shopifyStores[4])
                        for (st in genericStores) {
                            tasks.add(Runnable { fetchShopifySuggest(st.host, st.brand, cleanQ, 6, results) })
                        }
                    }
                }

                val latch = CountDownLatch(tasks.size)
                for (t in tasks) {
                    searchExecutor.execute {
                        try { t.run() } catch (_: Exception) {} finally { latch.countDown() }
                    }
                }
                try { latch.await(6500, TimeUnit.MILLISECONDS) } catch (_: Exception) {}

                // Deduplicate & optional category filter
                val seen = HashSet<String>()
                val finalArr = JSONArray()
                val snapshot = synchronized(results) { results.toList() }
                for (item in snapshot) {
                    val title = item.optString("title", "").trim()
                    val img = item.optString("image", "").trim()
                    if (title.isEmpty() || img.isEmpty()) continue
                    val normKey = title.lowercase().replace(Regex("[^a-z0-9]"), "")
                    if (normKey.length < 3 || seen.contains(normKey)) continue

                    if (cat.isNotEmpty() && cat != "popular" && cat != "all") {
                        val itemCat = item.optString("category", "").lowercase()
                        val hay = (title + " " + item.optString("description", "")).lowercase()
                        val match = when (cat) {
                            "cleanser" -> itemCat == "cleanser" || hay.contains("cleanser") || hay.contains("wash") || hay.contains("foam")
                            "serum" -> itemCat == "serum" || hay.contains("serum") || hay.contains("niacinamide") || hay.contains("vitamin c") || hay.contains("arbutin") || hay.contains("retinol") || hay.contains("hyaluronic")
                            "moisturizer" -> itemCat == "moisturizer" || hay.contains("moisturiz") || hay.contains("moisturis") || hay.contains("cream") || hay.contains("lotion") || hay.contains("gel") || hay.contains("b5") || hay.contains("ceramide")
                            "sunscreen" -> itemCat == "sunscreen" || hay.contains("spf") || hay.contains("sunscreen") || hay.contains("sun") || hay.contains("uv")
                            "exfoliant" -> hay.contains("glycolic") || hay.contains("exfoliat") || hay.contains("aha") || hay.contains("bha") || hay.contains("peel") || hay.contains("toner") || hay.contains("salicylic")
                            else -> true
                        }
                        if (!match) continue
                    }

                    seen.add(normKey)
                    finalArr.put(item)
                    if (finalArr.length() >= 30) break
                }

                val payloadJson = JSONObject.quote(finalArr.toString())
                val safeReqId = JSONObject.quote(reqId)
                webView.post {
                    webView.evaluateJavascript("window.onOnlineProductsResult && window.onOnlineProductsResult($safeReqId, $payloadJson);", null)
                }
            }
        }

        private fun httpGetText(urlStr: String): String? {
            var conn: HttpURLConnection? = null
            return try {
                conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 4500
                    readTimeout = 5500
                    instanceFollowRedirects = true
                    setRequestProperty("User-Agent", "LumiereSkincareApp/1.8 (Android)")
                    setRequestProperty("Accept", "application/json")
                }
                if (conn.responseCode !in 200..299) return null
                BufferedReader(InputStreamReader(conn.inputStream, Charsets.UTF_8)).use { it.readText() }
            } catch (_: Exception) {
                null
            } finally {
                conn?.disconnect()
            }
        }

        private fun cleanHtml(raw: String): String {
            return raw.replace(Regex("<[^>]*>"), " ")
                .replace("&amp;", "&")
                .replace("&nbsp;", " ")
                .replace("&#39;", "'")
                .replace("&quot;", "\"")
                .replace(Regex("\\s+"), " ")
                .trim()
        }

        private fun normalizeImgUrl(raw: String?): String {
            if (raw.isNullOrBlank()) return ""
            var u = raw.trim()
            if (u.startsWith("//")) u = "https:$u"
            else if (u.startsWith("http://")) u = u.replaceFirst("http://", "https://")
            return u
        }

        private fun inferMeta(title: String, desc: String): Triple<String, String, Int> {
            val s = (title + " " + desc).lowercase()
            return when {
                s.contains("spf") || s.contains("sunscreen") || s.contains("sun block") || s.contains("sunblock") ->
                    Triple("sunscreen", "tube", 45)
                s.contains("cleanser") || s.contains("face wash") || s.contains("facial wash") || s.contains("cleansing") || s.contains("micellar") ->
                    Triple("cleanser", "pump", 60)
                s.contains("moisturiz") || s.contains("moisturis") || s.contains("cream") || s.contains("lotion") || s.contains("balm") || s.contains("barrier") || s.contains("b5") ->
                    Triple("moisturizer", "jar", 50)
                s.contains("serum") || s.contains("niacinamide") || s.contains("vitamin c") || s.contains("retinol") || s.contains("arbutin") || s.contains("hyaluronic") || s.contains("glycolic") || s.contains("toner") || s.contains("acid") ->
                    Triple("serum", "dropper", 45)
                else -> Triple("serum", "dropper", 45)
            }
        }

        private fun fetchShopifySuggest(host: String, brand: String, query: String, limit: Int, out: MutableList<JSONObject>) {
            val enc = URLEncoder.encode(query, "UTF-8")
            val txt = httpGetText("https://$host/search/suggest.json?q=$enc&resources[type]=product&resources[limit]=$limit") ?: return
            val root = JSONObject(txt)
            val prods = root.optJSONObject("resources")?.optJSONObject("results")?.optJSONArray("products") ?: return
            for (i in 0 until prods.length()) {
                val p = prods.optJSONObject(i) ?: continue
                val title = p.optString("title", "").trim()
                if (title.isEmpty() || title.lowercase().contains("hair") || title.lowercase().contains("shampoo") || title.lowercase().contains("kit") || title.lowercase().contains("combo") || title.lowercase().contains("bundle")) continue
                val img = normalizeImgUrl(p.optString("image", "").ifEmpty { p.optJSONObject("featured_image")?.optString("url", "") ?: "" })
                if (img.isEmpty()) continue
                val body = cleanHtml(p.optString("body", ""))
                val (cat, shape, uses) = inferMeta(title, body)
                val obj = JSONObject().apply {
                    put("id", "sh_${host}_${p.optString("id", i.toString())}")
                    put("title", title)
                    put("brand", p.optString("vendor", "").ifBlank { brand })
                    put("image", img)
                    put("description", body.take(260).ifBlank { "$brand skincare formulation tailored for daily ritual care." })
                    put("category", cat)
                    put("shape", shape)
                    put("uses", uses)
                }
                out.add(obj)
            }
        }

        private fun fetchShopifyProducts(host: String, brand: String, limit: Int, out: MutableList<JSONObject>) {
            val txt = httpGetText("https://$host/products.json?limit=$limit") ?: return
            val prods = JSONObject(txt).optJSONArray("products") ?: return
            for (i in 0 until prods.length()) {
                val p = prods.optJSONObject(i) ?: continue
                val title = p.optString("title", "").trim()
                val tl = title.lowercase()
                if (title.isEmpty() || tl.contains("hair") || tl.contains("shampoo") || tl.contains("conditioner") || tl.contains("combo") || tl.contains("bundle") || tl.contains("kit") || tl.contains("body wash")) continue
                val imgs = p.optJSONArray("images")
                val img = if (imgs != null && imgs.length() > 0) normalizeImgUrl(imgs.optJSONObject(0)?.optString("src", "")) else ""
                if (img.isEmpty()) continue
                val body = cleanHtml(p.optString("body_html", ""))
                val (cat, shape, uses) = inferMeta(title, body)
                val obj = JSONObject().apply {
                    put("id", "sp_${host}_${p.optString("id", i.toString())}")
                    put("title", title)
                    put("brand", p.optString("vendor", "").ifBlank { brand })
                    put("image", img)
                    put("description", body.take(260).ifBlank { "$brand skincare formulation tailored for daily ritual care." })
                    put("category", cat)
                    put("shape", shape)
                    put("uses", uses)
                }
                out.add(obj)
            }
        }

        private fun fetchOpenBeautyFacts(query: String, limit: Int, out: MutableList<JSONObject>) {
            val enc = URLEncoder.encode(query, "UTF-8")
            val url = "https://world.openbeautyfacts.org/cgi/search.pl?search_terms=$enc&search_simple=1&action=process&json=1&page_size=$limit&fields=code,product_name,brands,image_front_url,image_url,quantity,ingredients_text"
            val txt = httpGetText(url) ?: return
            val prods = JSONObject(txt).optJSONArray("products") ?: return
            for (i in 0 until prods.length()) {
                val p = prods.optJSONObject(i) ?: continue
                val title = p.optString("product_name", "").trim()
                val img = normalizeImgUrl(p.optString("image_front_url", "").ifEmpty { p.optString("image_url", "") })
                if (title.length < 3 || img.isEmpty()) continue
                val brand = p.optString("brands", "").split(",").firstOrNull()?.trim().orEmpty().ifBlank { "Skincare" }
                val qty = p.optString("quantity", "").trim()
                val ingr = cleanHtml(p.optString("ingredients_text", ""))
                val desc = buildString {
                    if (qty.isNotEmpty()) append("Pack size: $qty. ")
                    if (ingr.isNotEmpty()) append("Key ingredients: ${ingr.take(190)}")
                    else append("Verified skincare product by $brand.")
                }.trim()
                val (cat, shape, uses) = inferMeta(title, desc)
                val obj = JSONObject().apply {
                    put("id", "obf_${p.optString("code", i.toString())}")
                    put("title", title)
                    put("brand", brand)
                    put("image", img)
                    put("description", desc)
                    put("category", cat)
                    put("shape", shape)
                    put("uses", uses)
                }
                out.add(obj)
            }
        }

        @JavascriptInterface
        fun syncStateToCloud(stateJson: String) {
            if (!firebaseReady) return
            val uid = FirebaseAuth.getInstance().currentUser?.uid ?: return
            val data = hashMapOf(
                "stateJson" to stateJson,
                "updatedAt" to System.currentTimeMillis()
            )
            FirebaseFirestore.getInstance().collection("users").document(uid).set(data)
        }
    }
}
