package com.lumiere.skincare

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.FaceRetouchingNatural
import androidx.compose.material.icons.rounded.Spa
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        ConciergeScheduler.scheduleAllDailyWindows(this)

        setContent {
            LumiereApp()
        }
    }
}

@Composable
fun LumiereApp() {
    var activeTab by remember { mutableIntStateOf(0) }
    var showRitualLogger by remember { mutableStateOf(false) }
    var minuteOverride by remember { mutableFloatStateOf(SolarClockEngine.currentMinuteOfDay()) }

    val atmosphere = remember(minuteOverride) { SolarClockEngine.evaluate(minuteOverride) }

    var products by remember {
        mutableStateOf(
            listOf(
                SkincareProduct("1", "Velvet Cleanser", "Gentle Amino Wash", BottleShape.PUMP, Color(0xFF7DD3FC), 12),
                SkincareProduct("2", "Niacinamide 10%", "Pore & Glow Serum", BottleShape.DROPPER, Color(0xFFFDE68A), 18),
                SkincareProduct("3", "Ceramide Cloud", "Barrier Moisturizer", BottleShape.JAR, Color(0xFFF8FAFC), 15),
                SkincareProduct("4", "Solar Shield", "Invisible SPF 50+", BottleShape.TUBE, Color(0xFFFDBA74), 9)
            )
        )
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(listOf(atmosphere.bgTop, atmosphere.bgBottom)))
            .statusBarsPadding()
    ) {
        if (showRitualLogger) {
            RitualLoggerScreen(
                products = products,
                atmosphere = atmosphere,
                onRitualComplete = { completedIds ->
                    products = products.map { p ->
                        if (p.id in completedIds) p.copy(applications = (p.applications + 1).coerceAtMost(p.maxApplications))
                        else p
                    }
                    showRitualLogger = false
                },
                onDismiss = { showRitualLogger = false }
            )
        } else {
            if (activeTab == 0) {
                Column(modifier = Modifier.fillMaxSize().padding(horizontal = 20.dp)) {
                    Spacer(Modifier.height(16.dp))
                    Text(
                        text = "LUMIÈRE • ${atmosphere.phaseName.uppercase()}",
                        color = atmosphere.accent,
                        fontSize = 12.sp,
                        letterSpacing = 2.5.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    Text(text = "Your Glass Trophy Shelf", color = Color.White, fontSize = 26.sp, fontWeight = FontWeight.Light)

                    Slider(
                        value = minuteOverride,
                        onValueChange = { minuteOverride = it },
                        valueRange = 0f..1440f,
                        colors = SliderDefaults.colors(
                            thumbColor = atmosphere.accent,
                            activeTrackColor = atmosphere.accent.copy(alpha = 0.6f)
                        )
                    )

                    LazyVerticalGrid(
                        columns = GridCells.Fixed(2),
                        contentPadding = PaddingValues(bottom = 120.dp),
                        verticalArrangement = Arrangement.spacedBy(16.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        items(products) { product ->
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(28.dp))
                                    .background(Color.White.copy(alpha = 0.05f))
                                    .border(1.dp, Color.White.copy(alpha = 0.12f), RoundedCornerShape(28.dp))
                                    .padding(vertical = 12.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                LuxuryGlassBottle(product = product)
                            }
                        }
                    }
                }
            } else {
                SkinMirrorScreen(atmosphere = atmosphere)
            }

            Row(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .padding(bottom = 20.dp)
                    .clip(CircleShape)
                    .background(Color(0xFF10131C).copy(alpha = 0.82f))
                    .border(1.dp, Color.White.copy(alpha = 0.16f), CircleShape)
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(24.dp)
            ) {
                IconButton(onClick = { activeTab = 0 }) {
                    Icon(Icons.Rounded.Spa, contentDescription = "Gallery", tint = if (activeTab == 0) atmosphere.accent else Color.White.copy(0.5f))
                }

                Box(
                    modifier = Modifier
                        .size(54.dp)
                        .clip(CircleShape)
                        .background(Brush.linearGradient(listOf(atmosphere.accent, atmosphere.orbPrimary)))
                        .clickable { showRitualLogger = true },
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.Rounded.AutoAwesome, contentDescription = "Begin Ritual", tint = Color.Black)
                }

                IconButton(onClick = { activeTab = 1 }) {
                    Icon(Icons.Rounded.FaceRetouchingNatural, contentDescription = "Skin Mirror", tint = if (activeTab == 1) atmosphere.accent else Color.White.copy(0.5f))
                }
            }
        }
    }
}
