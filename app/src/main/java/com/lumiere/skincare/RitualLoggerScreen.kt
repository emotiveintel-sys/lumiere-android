package com.lumiere.skincare

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

@Composable
fun RitualLoggerScreen(
    products: List<SkincareProduct>,
    atmosphere: SolarAtmosphere,
    onRitualComplete: (List<String>) -> Unit,
    onDismiss: () -> Unit
) {
    var currentIndex by remember { mutableIntStateOf(0) }
    var swipeProgress by remember { mutableFloatStateOf(0f) }
    var timerSeconds by remember { mutableIntStateOf(0) }
    var timerRunning by remember { mutableStateOf(false) }
    val completedIds = remember { mutableStateListOf<String>() }
    val haptic = LocalHapticFeedback.current

    val currentProduct = products.getOrNull(currentIndex)

    LaunchedEffect(timerRunning) {
        while (timerRunning && timerSeconds > 0) {
            delay(1000L)
            timerSeconds--
        }
        if (timerSeconds == 0) timerRunning = false
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(listOf(atmosphere.bgTop, Color(0xFF050508))))
            .padding(24.dp)
    ) {
        if (currentProduct == null) {
            LaunchedEffect(Unit) { onRitualComplete(completedIds.toList()) }
            return@Box
        }

        Column(
            modifier = Modifier.fillMaxSize(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.SpaceBetween
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(top = 24.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "STEP ${currentIndex + 1} OF ${products.size}",
                    color = atmosphere.accent,
                    fontSize = 12.sp,
                    letterSpacing = 2.sp,
                    fontWeight = FontWeight.SemiBold
                )
                TextButton(onClick = onDismiss) {
                    Text("Close", color = Color.White.copy(alpha = 0.6f))
                }
            }

            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Box(contentAlignment = Alignment.Center, modifier = Modifier.size(220.dp)) {
                    val ringProgress by animateFloatAsState(
                        targetValue = if (timerRunning) timerSeconds / 60f else 1f,
                        label = "timerRing"
                    )
                    Canvas(modifier = Modifier.fillMaxSize()) {
                        drawArc(
                            color = currentProduct.liquidColor.copy(alpha = 0.25f),
                            startAngle = -90f,
                            sweepAngle = 360f,
                            useCenter = false,
                            style = Stroke(width = 6f)
                        )
                        drawArc(
                            color = currentProduct.liquidColor,
                            startAngle = -90f,
                            sweepAngle = 360f * ringProgress,
                            useCenter = false,
                            style = Stroke(width = 8f, cap = StrokeCap.Round)
                        )
                    }
                    LuxuryGlassBottle(product = currentProduct)
                }

                Spacer(Modifier.height(16.dp))
                Text(text = currentProduct.name, color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Light)
                Text(text = currentProduct.subtitle, color = Color.White.copy(alpha = 0.6f), fontSize = 14.sp)

                Spacer(Modifier.height(16.dp))
                OutlinedButton(
                    onClick = {
                        timerSeconds = 60
                        timerRunning = !timerRunning
                    },
                    shape = CircleShape,
                    colors = ButtonDefaults.outlinedButtonColors(contentColor = atmosphere.accent)
                ) {
                    Text(if (timerRunning) "Absorbing • ${timerSeconds}s" else "Start 60s Ritual Timer")
                }
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(68.dp)
                    .clip(CircleShape)
                    .background(Color.White.copy(alpha = 0.08f))
                    .pointerInput(currentIndex) {
                        detectHorizontalDragGestures(
                            onDragEnd = {
                                if (swipeProgress > 0.72f) {
                                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                    completedIds.add(currentProduct.id)
                                    swipeProgress = 0f
                                    timerRunning = false
                                    currentIndex++
                                } else {
                                    swipeProgress = 0f
                                }
                            },
                            onHorizontalDrag = { _, dragAmount ->
                                swipeProgress = (swipeProgress + dragAmount / size.width).coerceIn(0f, 1f)
                            }
                        )
                    },
                contentAlignment = Alignment.CenterStart
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxHeight()
                        .fillMaxWidth(swipeProgress.coerceAtLeast(0.18f))
                        .clip(CircleShape)
                        .background(
                            Brush.horizontalGradient(
                                listOf(
                                    currentProduct.liquidColor.copy(alpha = 0.35f),
                                    currentProduct.liquidColor.copy(alpha = 0.85f)
                                )
                            )
                        )
                )
                Text(
                    text = "Swipe liquid wave to infuse →",
                    color = Color.White.copy(alpha = 0.85f),
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.align(Alignment.Center)
                )
            }
        }
    }
}
