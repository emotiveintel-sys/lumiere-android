package com.lumiere.skincare

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.sin

enum class BottleShape { DROPPER, PUMP, JAR, TUBE }

data class SkincareProduct(
    val id: String,
    val name: String,
    val subtitle: String,
    val shape: BottleShape,
    val liquidColor: Color,
    val applications: Int,
    val maxApplications: Int = 30
) {
    val fillFraction: Float get() = (applications.toFloat() / maxApplications).coerceIn(0f, 1f)
}

@Composable
fun LuxuryGlassBottle(
    product: SkincareProduct,
    modifier: Modifier = Modifier
) {
    val infiniteTransition = rememberInfiniteTransition(label = "liquidWave")
    val wavePhase by infiniteTransition.animateFloat(
        initialValue = 0f,
        targetValue = (2 * PI).toFloat(),
        animationSpec = infiniteRepeatable(
            animation = tween(3200, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "wavePhase"
    )

    val animatedFill by animateFloatAsState(
        targetValue = product.fillFraction,
        animationSpec = spring(dampingRatio = 0.65f, stiffness = 120f),
        label = "fillLevel"
    )

    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = modifier.padding(8.dp)
    ) {
        Canvas(modifier = Modifier.size(width = 110.dp, height = 170.dp)) {
            val w = size.width
            val h = size.height

            drawOval(
                brush = Brush.radialGradient(
                    colors = listOf(product.liquidColor.copy(alpha = 0.35f), Color.Transparent),
                    center = Offset(w / 2, h * 0.94f),
                    radius = w * 0.55f
                ),
                topLeft = Offset(w * 0.1f, h * 0.86f),
                size = Size(w * 0.8f, h * 0.14f)
            )

            val bodyTop = when (product.shape) {
                BottleShape.JAR -> h * 0.38f
                BottleShape.DROPPER -> h * 0.28f
                else -> h * 0.24f
            }
            val bodyBottom = h * 0.90f
            val bodyLeft = if (product.shape == BottleShape.JAR) w * 0.12f else w * 0.20f
            val bodyRight = if (product.shape == BottleShape.JAR) w * 0.88f else w * 0.80f
            val corner = if (product.shape == BottleShape.JAR) 26f else 32f

            val vesselPath = Path().apply {
                addRoundRect(
                    androidx.compose.ui.geometry.RoundRect(
                        left = bodyLeft,
                        top = bodyTop,
                        right = bodyRight,
                        bottom = bodyBottom,
                        cornerRadius = CornerRadius(corner, corner)
                    )
                )
            }

            val capBrush = Brush.linearGradient(
                colors = listOf(Color(0xFF2B2B30), Color(0xFF52525B), Color(0xFF18181B))
            )
            when (product.shape) {
                BottleShape.DROPPER -> {
                    drawRoundRect(
                        brush = Brush.horizontalGradient(listOf(Color(0xFF9A7B3E), Color(0xFFF3E5AB), Color(0xFF8A6D3B))),
                        topLeft = Offset(w * 0.36f, bodyTop - h * 0.08f),
                        size = Size(w * 0.28f, h * 0.08f),
                        cornerRadius = CornerRadius(6f, 6f)
                    )
                    drawRoundRect(
                        brush = capBrush,
                        topLeft = Offset(w * 0.41f, bodyTop - h * 0.22f),
                        size = Size(w * 0.18f, h * 0.15f),
                        cornerRadius = CornerRadius(24f, 24f)
                    )
                }
                BottleShape.PUMP -> {
                    drawRoundRect(
                        brush = capBrush,
                        topLeft = Offset(w * 0.38f, bodyTop - h * 0.08f),
                        size = Size(w * 0.24f, h * 0.08f),
                        cornerRadius = CornerRadius(6f, 6f)
                    )
                    drawRoundRect(
                        brush = capBrush,
                        topLeft = Offset(w * 0.44f, bodyTop - h * 0.18f),
                        size = Size(w * 0.28f, h * 0.05f),
                        cornerRadius = CornerRadius(10f, 10f)
                    )
                }
                BottleShape.JAR -> {
                    drawRoundRect(
                        brush = Brush.horizontalGradient(listOf(Color(0xFF27272A), Color(0xFF52525B), Color(0xFF18181B))),
                        topLeft = Offset(w * 0.16f, bodyTop - h * 0.11f),
                        size = Size(w * 0.68f, h * 0.11f),
                        cornerRadius = CornerRadius(14f, 14f)
                    )
                }
                BottleShape.TUBE -> {
                    drawRoundRect(
                        brush = capBrush,
                        topLeft = Offset(w * 0.34f, bodyTop - h * 0.10f),
                        size = Size(w * 0.32f, h * 0.10f),
                        cornerRadius = CornerRadius(8f, 8f)
                    )
                }
            }

            drawPath(
                path = vesselPath,
                brush = Brush.linearGradient(
                    colors = listOf(
                        Color.White.copy(alpha = 0.14f),
                        Color.White.copy(alpha = 0.04f),
                        Color.White.copy(alpha = 0.10f)
                    ),
                    start = Offset(bodyLeft, bodyTop),
                    end = Offset(bodyRight, bodyBottom)
                )
            )

            if (animatedFill > 0.01f) {
                clipPath(vesselPath) {
                    val liquidHeight = (bodyBottom - bodyTop) * animatedFill
                    val surfaceY = bodyBottom - liquidHeight
                    val waveAmplitude = 5f

                    val liquidPath = Path().apply {
                        moveTo(bodyLeft, bodyBottom)
                        lineTo(bodyLeft, surfaceY)
                        val steps = 24
                        val stepW = (bodyRight - bodyLeft) / steps
                        for (i in 0..steps) {
                            val x = bodyLeft + i * stepW
                            val y = surfaceY + sin(wavePhase + i * 0.45f) * waveAmplitude
                            lineTo(x, y)
                        }
                        lineTo(bodyRight, bodyBottom)
                        close()
                    }

                    drawPath(
                        path = liquidPath,
                        brush = Brush.verticalGradient(
                            colors = listOf(
                                product.liquidColor.copy(alpha = 0.92f),
                                product.liquidColor.copy(alpha = 0.65f)
                            ),
                            startY = surfaceY,
                            endY = bodyBottom
                        )
                    )
                }
            }

            drawLine(
                brush = Brush.verticalGradient(
                    listOf(Color.White.copy(alpha = 0.55f), Color.White.copy(alpha = 0.05f))
                ),
                start = Offset(bodyLeft + 10f, bodyTop + 16f),
                end = Offset(bodyLeft + 10f, bodyBottom - 16f),
                strokeWidth = 5f,
                cap = StrokeCap.Round
            )
            drawLine(
                color = Color.White.copy(alpha = 0.22f),
                start = Offset(bodyRight - 8f, bodyTop + 24f),
                end = Offset(bodyRight - 8f, bodyBottom - 24f),
                strokeWidth = 2.5f,
                cap = StrokeCap.Round
            )

            drawPath(
                path = vesselPath,
                brush = Brush.linearGradient(
                    colors = listOf(Color.White.copy(alpha = 0.5f), Color.White.copy(alpha = 0.12f))
                ),
                style = Stroke(width = 2.2f)
            )
        }

        Spacer(Modifier.height(6.dp))
        Text(text = product.name, color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Medium)
        Text(text = "${product.applications} / ${product.maxApplications} rituals", color = Color.White.copy(alpha = 0.55f), fontSize = 11.sp)
    }
}
