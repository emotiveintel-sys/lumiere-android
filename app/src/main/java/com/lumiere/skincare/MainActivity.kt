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

private class ShopSource(val brand: String, val host: String, val keys: List<String>)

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

                // Multi-brand e-commerce hubs (carry Cetaphil, CeraVe, Simple, Bioderma, La Roche-Posay, Neutrogena, Sebamed, Cosrx, BOJ, Minimalist, etc.)
                val multiBrandHubs = listOf(
                    ShopSource("Clinikally", "www.clinikally.com", listOf("clinikally")),
                    ShopSource("Beauty Barn", "beautybarn.in", listOf("beauty barn", "beautybarn")),
                    ShopSource("Sublime Life", "sublimelife.in", listOf("sublime"))
                )

                // Official brand Shopify storefronts (100% studio white-background packshots)
                val brandStores = listOf(
                    ShopSource("Minimalist", "beminimalist.co", listOf("minimalist", "beminimalist")),
                    ShopSource("Pilgrim", "discoverpilgrim.com", listOf("pilgrim")),
                    ShopSource("Dot & Key", "www.dotandkey.com", listOf("dot & key", "dot and key", "dotandkey", "dot")),
                    ShopSource("Plum", "plumgoodness.com", listOf("plum")),
                    ShopSource("Re'equil", "www.reequil.com", listOf("reequil", "re'equil")),
                    ShopSource("Deconstruct", "thedeconstruct.in", listOf("deconstruct")),
                    ShopSource("Foxtale", "foxtale.in", listOf("foxtale")),
                    ShopSource("Dr. Sheth's", "www.drsheths.com", listOf("dr sheth", "dr. sheth", "drsheth")),
                    ShopSource("Hyphen", "letshyphen.com", listOf("hyphen")),
                    ShopSource("Conscious Chemist", "consciouschemist.com", listOf("conscious chemist", "conscious")),
                    ShopSource("FormulaRx", "theformularx.com", listOf("formularx", "formula rx"))
                )

                val tasks = mutableListOf<Runnable>()

                if (cleanQ.isEmpty()) {
                    val catTerm = if (cat.isNotEmpty() && cat != "popular" && cat != "all") cat else ""
                    if (catTerm.isNotEmpty()) {
                        tasks.add(Runnable { fetchShopifySuggest("www.clinikally.com", "Clinikally", catTerm, 14, true, results) })
                        tasks.add(Runnable { fetchShopifySuggest("beminimalist.co", "Minimalist", catTerm, 8, false, results) })
                        tasks.add(Runnable { fetchShopifySuggest("www.dotandkey.com", "Dot & Key", catTerm, 6, false, results) })
                        tasks.add(Runnable { fetchShopifySuggest("beautybarn.in", "Beauty Barn", catTerm, 6, true, results) })
                    } else {
                        tasks.add(Runnable { fetchShopifyProducts("beminimalist.co", "Minimalist", 10, false, results) })
                        tasks.add(Runnable { fetchShopifySuggest("www.clinikally.com", "Clinikally", "cetaphil", 6, true, results) })
                        tasks.add(Runnable { fetchShopifySuggest("www.clinikally.com", "Clinikally", "cerave", 6, true, results) })
                        tasks.add(Runnable { fetchShopifySuggest("www.clinikally.com", "Clinikally", "simple", 5, true, results) })
                        tasks.add(Runnable { fetchShopifyProducts("discoverpilgrim.com", "Pilgrim", 6, false, results) })
                        tasks.add(Runnable { fetchShopifyProducts("www.dotandkey.com", "Dot & Key", 6, false, results) })
                    }
                } else {
                    val matchedBrand = brandStores.firstOrNull { st -> st.keys.any { lowerQ.contains(it) } }
                    if (matchedBrand != null) {
                        val stripped = matchedBrand.keys.fold(lowerQ) { acc, k -> acc.replace(k, "") }.trim()
                        val searchWord = if (stripped.length >= 2) stripped else if (cat != "popular" && cat != "all" && cat.isNotEmpty()) cat else ""
                        tasks.add(Runnable {
                            if (searchWord.isEmpty()) {
                                fetchShopifyProducts(matchedBrand.host, matchedBrand.brand, 24, false, results)
                            } else {
                                fetchShopifySuggest(matchedBrand.host, matchedBrand.brand, searchWord, 20, false, results)
                            }
                        })
                        // Also query Clinikally for extra SKUs
                        tasks.add(Runnable { fetchShopifySuggest("www.clinikally.com", "Clinikally", cleanQ, 12, true, results) })
                    } else {
                        // Search across multi-brand shopping hubs (Cetaphil, Simple, CeraVe, Bioderma, Neutrogena, Cosrx, La Roche-Posay, etc.)
                        val qWithCat = if (cat.isNotEmpty() && cat != "popular" && cat != "all" && !lowerQ.contains(cat)) "$cleanQ $cat" else cleanQ
                        for (hub in multiBrandHubs) {
                            tasks.add(Runnable { fetchShopifySuggest(hub.host, hub.brand, qWithCat, 16, true, results) })
                        }
                        // Also query top D2C stores in case user typed an ingredient like "salicylic acid" or "spf 50"
                        listOf(brandStores[0], brandStores[1], brandStores[2], brandStores[4], brandStores[6]).forEach { st ->
                            tasks.add(Runnable { fetchShopifySuggest(st.host, st.brand, cleanQ, 6, false, results) })
                        }
                    }
                }

                val latch = CountDownLatch(tasks.size)
                for (t in tasks) {
                    searchExecutor.execute {
                        try { t.run() } catch (_: Exception) {} finally { latch.countDown() }
                    }
                }
                try { latch.await(7000, TimeUnit.MILLISECONDS) } catch (_: Exception) {}

                // Score, deduplicate, and filter
                val qTokens = lowerQ.split(Regex("\\s+")).filter { it.length >= 2 }
                val snapshot = synchronized(results) { results.toList() }

                val scored = snapshot.mapNotNull { item ->
                    val title = item.optString("title", "").trim()
                    val brand = item.optString("brand", "").trim()
                    val img = item.optString("image", "").trim()
                    if (title.length < 3 || img.isEmpty()) return@mapNotNull null

                    if (cat.isNotEmpty() && cat != "popular" && cat != "all") {
                        val itemCat = item.optString("category", "").lowercase()
                        val hay = (title + " " + item.optString("description", "")).lowercase()
                        val match = when (cat) {
                            "cleanser" -> itemCat == "cleanser" || hay.contains("cleanser") || hay.contains("wash") || hay.contains("foam") || hay.contains("micellar")
                            "serum" -> itemCat == "serum" || hay.contains("serum") || hay.contains("niacinamide") || hay.contains("vitamin c") || hay.contains("arbutin") || hay.contains("retinol") || hay.contains("hyaluronic") || hay.contains("essence")
                            "moisturizer" -> itemCat == "moisturizer" || hay.contains("moisturiz") || hay.contains("moisturis") || hay.contains("cream") || hay.contains("lotion") || hay.contains("gel") || hay.contains("b5") || hay.contains("ceramide")
                            "sunscreen" -> itemCat == "sunscreen" || hay.contains("spf") || hay.contains("sunscreen") || hay.contains("sun") || hay.contains("uv")
                            "exfoliant" -> hay.contains("glycolic") || hay.contains("exfoliat") || hay.contains("aha") || hay.contains("bha") || hay.contains("peel") || hay.contains("toner") || hay.contains("salicylic")
                            else -> true
                        }
                        if (!match) return@mapNotNull null
                    }

                    val hayLower = (title + " " + brand).lowercase()
                    var score = item.optInt("priority", 0)
                    if (qTokens.isNotEmpty()) {
                        var tokenHits = 0
                        for (tk in qTokens) {
                            if (hayLower.contains(tk)) {
                                tokenHits++
                                score += 10
                            }
                        }
                        if (tokenHits == qTokens.size) score += 25
                        if (brand.lowercase() == lowerQ || title.lowercase().startsWith(lowerQ)) score += 20
                    }
                    Pair(score, item)
                }.sortedByDescending { it.first }

                val seen = HashSet<String>()
                val finalArr = JSONArray()
                for ((_, item) in scored) {
                    val normKey = item.optString("title", "").lowercase().replace(Regex("[^a-z0-9]"), "")
                    if (normKey.length < 3 || seen.contains(normKey)) continue
                    seen.add(normKey)
                    item.remove("priority")
                    finalArr.put(item)
                    if (finalArr.length() >= 36) break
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
                    setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36")
                    setRequestProperty("Accept", "application/json, text/plain, */*")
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

        private fun isSkincareProduct(title: String): Boolean {
            val tl = title.lowercase()
            val excluded = listOf("shampoo", "hair serum", "hair oil", "hair mask", "conditioner", "scalp", "beard", "perfume", "eau de", "deodorant", "body wash", "shower gel", "combo", "bundle", "routine kit", "gift set", "trio", "duo", "pack of 2", "pack of 3", "consultation", "tablet", "capsule", "gummies")
            return excluded.none { tl.contains(it) }
        }

        private fun inferMeta(title: String, desc: String): Triple<String, String, Int> {
            val s = (title + " " + desc).lowercase()
            return when {
                s.contains("spf") || s.contains("sunscreen") || s.contains("sun block") || s.contains("sunblock") || s.contains("uv doux") ->
                    Triple("sunscreen", "tube", 45)
                s.contains("cleanser") || s.contains("face wash") || s.contains("facial wash") || s.contains("cleansing") || s.contains("micellar") || s.contains("foaming wash") ->
                    Triple("cleanser", "pump", 60)
                s.contains("moisturiz") || s.contains("moisturis") || s.contains("cream") || s.contains("lotion") || s.contains("balm") || s.contains("barrier") || s.contains("b5") || s.contains("ceramide") ->
                    Triple("moisturizer", "jar", 50)
                s.contains("serum") || s.contains("niacinamide") || s.contains("vitamin c") || s.contains("retinol") || s.contains("arbutin") || s.contains("hyaluronic") || s.contains("glycolic") || s.contains("toner") || s.contains("essence") || s.contains("acid") ->
                    Triple("serum", "dropper", 45)
                else -> Triple("skincare", "dropper", 45)
            }
        }

        private fun fetchShopifySuggest(host: String, fallbackBrand: String, query: String, limit: Int, isHub: Boolean, out: MutableList<JSONObject>) {
            val enc = URLEncoder.encode(query, "UTF-8")
            val txt = httpGetText("https://$host/search/suggest.json?q=$enc&resources[type]=product&resources[limit]=$limit") ?: return
            val root = JSONObject(txt)
            val prods = root.optJSONObject("resources")?.optJSONObject("results")?.optJSONArray("products") ?: return
            for (i in 0 until prods.length()) {
                val p = prods.optJSONObject(i) ?: continue
                val title = p.optString("title", "").trim()
                if (title.isEmpty() || !isSkincareProduct(title)) continue
                val img = normalizeImgUrl(p.optString("image", "").ifEmpty { p.optJSONObject("featured_image")?.optString("url", "") ?: "" })
                if (img.isEmpty()) continue
                val vendor = p.optString("vendor", "").trim()
                val resolvedBrand = if (vendor.isNotEmpty() && !vendor.equals("Clinikally", true) && !vendor.equals("Beauty Barn", true) && !vendor.equals("Sublime Life", true)) {
                    vendor
                } else if (!isHub) {
                    fallbackBrand
                } else {
                    title.split(" ").firstOrNull()?.take(20) ?: fallbackBrand
                }
                val body = cleanHtml(p.optString("body", ""))
                val (cat, shape, uses) = inferMeta(title, body)
                val obj = JSONObject().apply {
                    put("id", "sh_${host}_${p.optString("id", i.toString())}")
                    put("title", title)
                    put("brand", resolvedBrand)
                    put("image", img)
                    put("description", body.take(360).ifBlank { "$resolvedBrand skincare formulation designed for targeted daily care." })
                    put("category", cat)
                    put("shape", shape)
                    put("uses", uses)
                    put("priority", if (isHub) 8 else 12)
                }
                out.add(obj)
            }
        }

        private fun fetchShopifyProducts(host: String, fallbackBrand: String, limit: Int, isHub: Boolean, out: MutableList<JSONObject>) {
            val txt = httpGetText("https://$host/products.json?limit=$limit") ?: return
            val prods = JSONObject(txt).optJSONArray("products") ?: return
            for (i in 0 until prods.length()) {
                val p = prods.optJSONObject(i) ?: continue
                val title = p.optString("title", "").trim()
                if (title.isEmpty() || !isSkincareProduct(title)) continue
                val imgs = p.optJSONArray("images")
                val img = if (imgs != null && imgs.length() > 0) normalizeImgUrl(imgs.optJSONObject(0)?.optString("src", "")) else ""
                if (img.isEmpty()) continue
                val vendor = p.optString("vendor", "").trim()
                val resolvedBrand = if (vendor.isNotEmpty()) vendor else fallbackBrand
                val body = cleanHtml(p.optString("body_html", ""))
                val (cat, shape, uses) = inferMeta(title, body)
                val obj = JSONObject().apply {
                    put("id", "sp_${host}_${p.optString("id", i.toString())}")
                    put("title", title)
                    put("brand", resolvedBrand)
                    put("image", img)
                    put("description", body.take(360).ifBlank { "$resolvedBrand skincare formulation designed for targeted daily care." })
                    put("category", cat)
                    put("shape", shape)
                    put("uses", uses)
                    put("priority", if (isHub) 8 else 12)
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
