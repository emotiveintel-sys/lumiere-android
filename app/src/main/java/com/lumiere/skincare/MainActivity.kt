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
