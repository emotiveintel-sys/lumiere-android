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

                val effectiveQuery = when {
                    cleanQ.isNotEmpty() && cat.isNotEmpty() && cat != "popular" && cat != "all" && !lowerQ.contains(cat) ->
                        "$cleanQ $cat"
                    cleanQ.isNotEmpty() -> cleanQ
                    cat.isNotEmpty() && cat != "popular" && cat != "all" -> "best skincare $cat"
                    else -> "popular skincare cleanser serum moisturizer sunscreen"
                }

                val tasks = mutableListOf<Runnable>()

                // 1. Open-Internet Shopping & Product Search via Bing (covers 100% of brands: Simple, Cetaphil, Pond's, Nivea, Garnier, CeraVe, Minimalist, etc.)
                tasks.add(Runnable { fetchBingWebProducts(effectiveQuery, 24, results) })

                // 2. Open-Internet Product Search via DuckDuckGo (independent global backup)
                tasks.add(Runnable { fetchDuckDuckGoProducts(effectiveQuery, 18, results) })

                // 3. Parallel Pharmacy/D2C Enrichment for rich descriptions when available
                tasks.add(Runnable { fetchShopifySuggest("www.clinikally.com", "Clinikally", effectiveQuery, 8, true, results) })
                if (lowerQ.contains("minimalist") || cleanQ.isEmpty()) {
                    val mq = if (cleanQ.isEmpty()) "cleanser" else cleanQ.replace("minimalist", "", ignoreCase = true).trim().ifEmpty { "serum" }
                    tasks.add(Runnable { fetchShopifySuggest("beminimalist.co", "Minimalist", mq, 6, false, results) })
                }

                val latch = CountDownLatch(tasks.size)
                for (t in tasks) {
                    searchExecutor.execute {
                        try { t.run() } catch (_: Exception) {} finally { latch.countDown() }
                    }
                }
                try { latch.await(7500, TimeUnit.MILLISECONDS) } catch (_: Exception) {}

                // Score, deduplicate, and return top 32 pure-online results
                val qTokens = lowerQ.split(Regex("\\s+")).filter { it.length >= 2 }
                val snapshot = synchronized(results) { results.toList() }

                val scored = snapshot.mapNotNull { item ->
                    val title = item.optString("title", "").trim()
                    val brand = item.optString("brand", "").trim()
                    val img = item.optString("image", "").trim()
                    if (title.length < 3 || img.isEmpty()) return@mapNotNull null

                    val hayLower = (title + " " + brand).lowercase()
                    var score = item.optInt("priority", 0)
                    if (qTokens.isNotEmpty()) {
                        var hits = 0
                        for (tk in qTokens) {
                            if (hayLower.contains(tk)) {
                                hits++
                                score += 14
                            }
                        }
                        if (hits == qTokens.size) score += 30
                    }
                    Pair(score, item)
                }.sortedByDescending { it.first }

                val seen = HashSet<String>()
                val finalArr = JSONArray()
                for ((_, item) in scored) {
                    val normKey = item.optString("title", "").lowercase().replace(Regex("[^a-z0-9]"), "").take(28)
                    if (normKey.length < 4 || seen.contains(normKey)) continue
                    seen.add(normKey)
                    item.remove("priority")
                    finalArr.put(item)
                    if (finalArr.length() >= 32) break
                }

                val payloadJson = JSONObject.quote(finalArr.toString())
                val safeReqId = JSONObject.quote(reqId)
                webView.post {
                    webView.evaluateJavascript("window.onOnlineProductsResult && window.onOnlineProductsResult($safeReqId, $payloadJson);", null)
                }
            }
        }

        private fun httpGetText(urlStr: String, extraReferer: String? = null): String? {
            var conn: HttpURLConnection? = null
            return try {
                conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 5000
                    readTimeout = 6000
                    instanceFollowRedirects = true
                    setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36")
                    setRequestProperty("Accept", "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8")
                    setRequestProperty("Accept-Language", "en-IN,en;q=0.9")
                    if (!extraReferer.isNullOrEmpty()) {
                        setRequestProperty("Referer", extraReferer)
                    }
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

        private fun cleanProductTitle(raw: String): String {
            var t = cleanHtml(raw)
            val splitters = listOf(" | ", " - Buy ", " : Amazon", " - Amazon", " - Flipkart", " - Nykaa", " | Nykaa", " | Purplle", " | Tira", " - 1mg", " - Price")
            for (sp in splitters) {
                val idx = t.indexOf(sp, ignoreCase = true)
                if (idx > 6) t = t.substring(0, idx)
            }
            return t.replace(Regex("^Buy\\s+", RegexOption.IGNORE_CASE), "")
                .replace(Regex("\\s+Online.*$", RegexOption.IGNORE_CASE), "")
                .trim()
                .take(90)
        }

        private fun inferBrandFromTitle(title: String, fallback: String): String {
            val knownBrands = listOf(
                "Minimalist", "Simple", "Cetaphil", "CeraVe", "Pilgrim", "Dot & Key", "Plum",
                "Re'equil", "Deconstruct", "Foxtale", "Dr. Sheth's", "Neutrogena", "Bioderma",
                "La Roche-Posay", "The Ordinary", "Cosrx", "Beauty of Joseon", "Sebamed",
                "Garnier", "Pond's", "Nivea", "Mamaearth", "The Derma Co", "Aqualogica",
                "Lakme", "L'Oreal", "Olay", "Clinique", "Innisfree", "Laneige", "Eucerin",
                "Aveeno", "Himalaya", "Biotique", "Kaya", "Episoft", "UV Doux", "Fixderma",
                "Hyphen", "Conscious Chemist", "FormulaRx", "Isntree", "Klairs"
            )
            val lower = title.lowercase()
            for (b in knownBrands) {
                if (lower.contains(b.lowercase())) return b
            }
            val firstWord = title.split(" ").firstOrNull()?.trim().orEmpty()
            return if (firstWord.length in 2..18) firstWord else fallback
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

        private fun fetchBingWebProducts(query: String, limit: Int, out: MutableList<JSONObject>) {
            val enc = URLEncoder.encode("$query skincare product", "UTF-8")
            val url = "https://www.bing.com/images/async?q=$enc&first=0&count=$limit&mmasync=1"
            val htmlTxt = httpGetText(url, "https://www.bing.com/") ?: return
            val pattern = Regex("m=\"(\\{[^\"]*&quot;murl&quot;[^\"]*\\})\"")
            val matches = pattern.findAll(htmlTxt).take(limit)
            var idx = 0
            for (m in matches) {
                val decoded = m.groupValues[1]
                    .replace("&quot;", "\"")
                    .replace("&amp;", "&")
                    .replace("&#39;", "'")
                try {
                    val j = JSONObject(decoded)
                    val img = normalizeImgUrl(j.optString("murl", "").ifEmpty { j.optString("turl", "") })
                    val rawTitle = j.optString("t", "").trim()
                    val purl = j.optString("purl", "").lowercase()
                    if (img.isEmpty() || rawTitle.length < 3) continue
                    val title = cleanProductTitle(rawTitle)
                    if (title.length < 3) continue
                    val brand = inferBrandFromTitle(title, "Skincare")
                    val (cat, shape, uses) = inferMeta(title, "")
                    val isShop = listOf("nykaa", "amazon", "flipkart", "tira", "purplle", "1mg", "clinikally", "myntra", "bigbasket", "beminimalist", "simple", "cetaphil", "cerave", "pilgrim", "dotandkey").any { purl.contains(it) }
                    val obj = JSONObject().apply {
                        put("id", "bing_${idx++}_${title.hashCode()}")
                        put("title", title)
                        put("brand", brand)
                        put("image", img)
                        put("description", "$title by $brand. Sourced live from online shopping listings for your skincare shelf.")
                        put("category", cat)
                        put("shape", shape)
                        put("uses", uses)
                        put("priority", if (isShop) 16 else 9)
                    }
                    out.add(obj)
                } catch (_: Exception) {}
            }
        }

        private fun fetchDuckDuckGoProducts(query: String, limit: Int, out: MutableList<JSONObject>) {
            val enc = URLEncoder.encode("$query skincare product", "UTF-8")
            val page = httpGetText("https://duckduckgo.com/?q=$enc&iax=images&ia=images", "https://duckduckgo.com/") ?: return
            val vqdMatch = Regex("vqd=['\"]?([0-9a-zA-Z_-]+)['\"]?").find(page) ?: return
            val vqd = vqdMatch.groupValues[1]
            val jsonTxt = httpGetText("https://duckduckgo.com/i.js?l=in-en&o=json&q=$enc&vqd=$vqd&f=,,,,,&p=1", "https://duckduckgo.com/") ?: return
            val arr = JSONObject(jsonTxt).optJSONArray("results") ?: return
            val count = minOf(limit, arr.length())
            for (i in 0 until count) {
                val p = arr.optJSONObject(i) ?: continue
                val img = normalizeImgUrl(p.optString("image", "").ifEmpty { p.optString("thumbnail", "") })
                val rawTitle = p.optString("title", "").trim()
                if (img.isEmpty() || rawTitle.length < 3) continue
                val title = cleanProductTitle(rawTitle)
                if (title.length < 3) continue
                val brand = inferBrandFromTitle(title, "Skincare")
                val (cat, shape, uses) = inferMeta(title, "")
                val srcUrl = p.optString("url", "").lowercase()
                val isShop = listOf("nykaa", "amazon", "flipkart", "tira", "purplle", "1mg", "clinikally", "myntra", "bigbasket", "beminimalist").any { srcUrl.contains(it) }
                val obj = JSONObject().apply {
                    put("id", "ddg_${i}_${title.hashCode()}")
                    put("title", title)
                    put("brand", brand)
                    put("image", img)
                    put("description", "$title by $brand. Sourced live from online shopping listings for your skincare shelf.")
                    put("category", cat)
                    put("shape", shape)
                    put("uses", uses)
                    put("priority", if (isShop) 15 else 8)
                }
                out.add(obj)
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
                if (title.isEmpty()) continue
                val img = normalizeImgUrl(p.optString("image", "").ifEmpty { p.optJSONObject("featured_image")?.optString("url", "") ?: "" })
                if (img.isEmpty()) continue
                val vendor = p.optString("vendor", "").trim()
                val resolvedBrand = if (vendor.isNotEmpty() && !vendor.equals("Clinikally", true)) vendor else inferBrandFromTitle(title, fallbackBrand)
                val body = cleanHtml(p.optString("body", ""))
                val (cat, shape, uses) = inferMeta(title, body)
                val obj = JSONObject().apply {
                    put("id", "sh_${host}_${p.optString("id", i.toString())}")
                    put("title", title)
                    put("brand", resolvedBrand)
                    put("image", img)
                    put("description", body.take(360).ifBlank { "$resolvedBrand skincare formulation." })
                    put("category", cat)
                    put("shape", shape)
                    put("uses", uses)
                    put("priority", if (isHub) 14 else 16)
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
