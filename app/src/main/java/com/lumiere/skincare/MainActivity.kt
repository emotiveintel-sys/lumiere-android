package com.lumiere.skincare

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.webkit.*
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader

class MainActivity : ComponentActivity() {

    private lateinit var webView: WebView
    private var topInsetDp = 32
    private var bottomInsetDp = 20

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { _ -> }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // True edge-to-edge with crisp WHITE status/nav bar icons
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        val insetsController = WindowCompat.getInsetsController(window, window.decorView)
        insetsController.isAppearanceLightStatusBars = false
        insetsController.isAppearanceLightNavigationBars = false

        // Schedule default background notifications
        val prefs = getSharedPreferences("lumiere_prefs", Context.MODE_PRIVATE)
        if (!prefs.contains("vibe")) {
            ConciergeScheduler.scheduleAllDailyWindows(this)
        }

        requestAppPermissions()

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#05070E"))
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
            .build()

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                pushInsetsToWeb()
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    request.grant(request.resources)
                }
            }
        }

        webView.addJavascriptInterface(AndroidBridge(this), "AndroidBridge")
        setContentView(webView)

        ViewCompat.setOnApplyWindowInsetsListener(webView) { _, windowInsets ->
            val insets = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars())
            val density = resources.displayMetrics.density
            topInsetDp = (insets.top / density).toInt().coerceAtLeast(24)
            bottomInsetDp = (insets.bottom / density).toInt().coerceAtLeast(16)
            pushInsetsToWeb()
            windowInsets
        }

        webView.loadUrl("https://appassets.androidplatform.net/assets/index.html")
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
        if (needed.isNotEmpty()) {
            permissionLauncher.launch(needed.toTypedArray())
        }
    }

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
                "light" -> vibrator.vibrate(VibrationEffect.createOneShot(14, 70))
                "medium" -> vibrator.vibrate(VibrationEffect.createOneShot(28, 140))
                "success" -> vibrator.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 22, 45, 38), intArrayOf(0, 120, 0, 210), -1))
                else -> vibrator.vibrate(VibrationEffect.createOneShot(18, 100))
            }
        }

        @JavascriptInterface
        fun scheduleNotifications(morning: String, uv: String, bath: String, night: String, vibe: String) {
            ConciergeScheduler.scheduleAllDailyWindows(context, morning, uv, bath, night, vibe)
        }

        @JavascriptInterface
        fun testNotification(slot: String, vibe: String) {
            ConciergeScheduler.sendImmediateNotification(context, slot, vibe)
        }

        @JavascriptInterface
        fun requestCameraPermission() {
            runOnUiThread { requestAppPermissions() }
        }
    }
}
