package com.lumiere.skincare

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import java.util.Calendar

data class SolarAtmosphere(
    val phaseName: String,
    val bgTop: Color,
    val bgBottom: Color,
    val orbPrimary: Color,
    val orbSecondary: Color,
    val accent: Color
)

object SolarClockEngine {
    private val anchors = listOf(
        0 to SolarAtmosphere("Night", Color(0xFF05070E), Color(0xFF0B1020), Color(0xFF1E294B), Color(0xFF0E172A), Color(0xFFA5B4FC)),
        300 to SolarAtmosphere("Early Morning", Color(0xFF1B141D), Color(0xFF2D1E26), Color(0xFFE09F7D), Color(0xFF8B5A6E), Color(0xFFF6C2A3)),
        480 to SolarAtmosphere("Late Morning", Color(0xFF161C24), Color(0xFF1F2B38), Color(0xFFF4D08A), Color(0xFF5FB3C9), Color(0xFFFDE68A)),
        690 to SolarAtmosphere("Afternoon", Color(0xFF111C22), Color(0xFF192B33), Color(0xFF5EEAD4), Color(0xFF38BDF8), Color(0xFF7DD3FC)),
        990 to SolarAtmosphere("Dusk", Color(0xFF1D1218), Color(0xFF2C1620), Color(0xFFF97316), Color(0xFF9333EA), Color(0xFFFB923C)),
        1140 to SolarAtmosphere("Evening", Color(0xFF0D0F1C), Color(0xFF17162B), Color(0xFF6366F1), Color(0xFFD4AF37), Color(0xFFE2C275)),
        1320 to SolarAtmosphere("Night", Color(0xFF05070E), Color(0xFF0B1020), Color(0xFF1E294B), Color(0xFF0E172A), Color(0xFFA5B4FC)),
        1440 to SolarAtmosphere("Night", Color(0xFF05070E), Color(0xFF0B1020), Color(0xFF1E294B), Color(0xFF0E172A), Color(0xFFA5B4FC))
    )

    fun currentMinuteOfDay(): Float {
        val cal = Calendar.getInstance()
        return cal.get(Calendar.HOUR_OF_DAY) * 60f + cal.get(Calendar.MINUTE)
    }

    fun evaluate(minuteOfDay: Float): SolarAtmosphere {
        val m = minuteOfDay.coerceIn(0f, 1440f)
        for (i in 0 until anchors.lastIndex) {
            val (t1, a1) = anchors[i]
            val (t2, a2) = anchors[i + 1]
            if (m in t1.toFloat()..t2.toFloat()) {
                val fraction = if (t2 == t1) 0f else (m - t1) / (t2 - t1)
                return SolarAtmosphere(
                    phaseName = if (fraction < 0.5f) a1.phaseName else a2.phaseName,
                    bgTop = lerp(a1.bgTop, a2.bgTop, fraction),
                    bgBottom = lerp(a1.bgBottom, a2.bgBottom, fraction),
                    orbPrimary = lerp(a1.orbPrimary, a2.orbPrimary, fraction),
                    orbSecondary = lerp(a1.orbSecondary, a2.orbSecondary, fraction),
                    accent = lerp(a1.accent, a2.accent, fraction)
                )
            }
        }
        return anchors.first().second
    }
}
