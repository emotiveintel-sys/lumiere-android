package com.lumiere.skincare

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
fun SkinMirrorScreen(atmosphere: SolarAtmosphere) {
    var splitRatio by remember { mutableFloatStateOf(0.5f) }
    var captureMode by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 20.dp, vertical = 16.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(text = "SKIN MIRROR", color = atmosphere.accent, fontSize = 12.sp, letterSpacing = 2.5.sp, fontWeight = FontWeight.SemiBold)
        Text(text = if (captureMode) "Align Face Contour" else "Day 1 vs. Today", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Light)

        Spacer(Modifier.height(20.dp))

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .clip(RoundedCornerShape(32.dp))
                .background(Color.White.copy(alpha = 0.06f))
                .pointerInput(captureMode) {
                    if (!captureMode) {
                        detectHorizontalDragGestures { _, dragAmount ->
                            splitRatio = (splitRatio + dragAmount / size.width).coerceIn(0.08f, 0.92f)
                        }
                    }
                }
        ) {
            if (captureMode) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    drawOval(
                        color = atmosphere.accent.copy(alpha = 0.65f),
                        topLeft = Offset(size.width * 0.18f, size.height * 0.15f),
                        size = androidx.compose.ui.geometry.Size(size.width * 0.64f, size.height * 0.65f),
                        style = Stroke(width = 3f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(14f, 12f), 0f))
                    )
                }
                Text(
                    text = "Front Camera Preview (CameraX Ready)",
                    color = Color.White.copy(alpha = 0.5f),
                    fontSize = 12.sp,
                    modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 24.dp)
                )
            } else {
                Row(modifier = Modifier.fillMaxSize()) {
                    Box(
                        modifier = Modifier
                            .fillMaxHeight()
                            .weight(splitRatio)
                            .background(Brush.verticalGradient(listOf(Color(0xFF2B2228), Color(0xFF161318)))),
                        contentAlignment = Alignment.TopStart
                    ) {
                        Text("DAY 1", color = Color.White.copy(0.7f), fontSize = 11.sp, modifier = Modifier.padding(16.dp))
                    }
                    Box(
                        modifier = Modifier
                            .fillMaxHeight()
                            .weight(1f - splitRatio)
                            .background(Brush.verticalGradient(listOf(Color(0xFF1E2D36), Color(0xFF101920)))),
                        contentAlignment = Alignment.TopEnd
                    ) {
                        Text("TODAY", color = atmosphere.accent, fontSize = 11.sp, modifier = Modifier.padding(16.dp))
                    }
                }

                Canvas(modifier = Modifier.fillMaxSize()) {
                    val x = size.width * splitRatio
                    drawLine(color = Color.White.copy(alpha = 0.85f), start = Offset(x, 0f), end = Offset(x, size.height), strokeWidth = 3f)
                    drawCircle(color = atmosphere.accent, radius = 18f, center = Offset(x, size.height / 2f))
                }
            }
        }

        Spacer(Modifier.height(16.dp))
        Button(
            onClick = { captureMode = !captureMode },
            shape = CircleShape,
            colors = ButtonDefaults.buttonColors(containerColor = atmosphere.accent, contentColor = Color.Black),
            modifier = Modifier.fillMaxWidth().height(52.dp)
        ) {
            Text(text = if (captureMode) "Capture Daily Skin Photo" else "Open Daily Skin Camera", fontWeight = FontWeight.SemiBold)
        }
        Spacer(Modifier.height(84.dp))
    }
}
