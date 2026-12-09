#!/data/data/com.termux/files/usr/bin/bash
set -e

PROJECT_DIR="ChromaPlayer"
echo "Creating $PROJECT_DIR project structure..."

mkdir -p "$PROJECT_DIR/.github/workflows"
mkdir -p "$PROJECT_DIR/app/src/main/java/com/chroma/player/data"
mkdir -p "$PROJECT_DIR/app/src/main/java/com/chroma/player/player"
mkdir -p "$PROJECT_DIR/app/src/main/java/com/chroma/player/ui"
mkdir -p "$PROJECT_DIR/app/src/main/res/values"

# 1. Root settings.gradle.kts
cat << 'EOF' > "$PROJECT_DIR/settings.gradle.kts"
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "ChromaPlayer"
include(":app")
EOF

# 2. Root build.gradle.kts
cat << 'EOF' > "$PROJECT_DIR/build.gradle.kts"
plugins {
    id("com.android.application") version "8.7.3" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.0.21" apply false
    id("com.google.devtools.ksp") version "2.0.21-1.0.28" apply false
}
EOF

# 3. gradle.properties
cat << 'EOF' > "$PROJECT_DIR/gradle.properties"
org.gradle.jvmargs=-Xmx4096m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
EOF

# 4. app/build.gradle.kts
cat << 'EOF' > "$PROJECT_DIR/app/build.gradle.kts"
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.devtools.ksp")
}

android {
    namespace = "com.chroma.player"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.chroma.player"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
    }
}

dependencies {
    val media3Version = "1.5.1"
    val roomVersion = "2.6.1"

    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.activity:activity-compose:1.9.3")

    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")

    // Media3 (4K/8K Hardware ExoPlayer + OpenGL Effects)
    implementation("androidx.media3:media3-exoplayer:$media3Version")
    implementation("androidx.media3:media3-ui:$media3Version")
    implementation("androidx.media3:media3-effect:$media3Version")
    implementation("androidx.media3:media3-session:$media3Version")

    // Room Database (Play Count & Resume Position)
    implementation("androidx.room:room-runtime:$roomVersion")
    implementation("androidx.room:room-ktx:$roomVersion")
    ksp("androidx.room:room-compiler:$roomVersion")

    // Coil Video Thumbnails
    implementation("io.coil-kt:coil-compose:2.7.0")
    implementation("io.coil-kt:coil-video:2.7.0")
}
EOF

# 5. AndroidManifest.xml
cat << 'EOF' > "$PROJECT_DIR/app/src/main/AndroidManifest.xml"
<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />
    <uses-permission
        android:name="android.permission.READ_EXTERNAL_STORAGE"
        android:maxSdkVersion="32" />

    <application
        android:allowBackup="true"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@style/Theme.ChromaPlayer">

        <activity
            android:name=".MainActivity"
            android:configChanges="orientation|screenSize|screenLayout|keyboardHidden"
            android:exported="true"
            android:launchMode="singleTask">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
EOF

# 6. Resources (strings.xml & themes.xml)
cat << 'EOF' > "$PROJECT_DIR/app/src/main/res/values/strings.xml"
<resources>
    <string name="app_name">Chroma Player</string>
</resources>
EOF

cat << 'EOF' > "$PROJECT_DIR/app/src/main/res/values/themes.xml"
<resources>
    <style name="Theme.ChromaPlayer" parent="android:Theme.Material.NoActionBar" />
</resources>
EOF

# 7. Data Layer: VideoModels.kt
cat << 'EOF' > "$PROJECT_DIR/app/src/main/java/com/chroma/player/data/VideoModels.kt"
package com.chroma.player.data

import android.net.Uri
import androidx.room.Dao
import androidx.room.Entity
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Upsert

enum class SortOption(val label: String) {
    DATE_NEWEST("Date: Newest to Oldest"),
    DATE_OLDEST("Date: Oldest to Newest"),
    SIZE_HIGH("Size: High to Low"),
    SIZE_LOW("Size: Low to High"),
    MOST_PLAYED("Most Played: High to Low")
}

data class VideoItem(
    val id: Long,
    val uri: Uri,
    val title: String,
    val folderId: String,
    val folderName: String,
    val durationMs: Long,
    val sizeBytes: Long,
    val dateAddedSec: Long,
    val width: Int,
    val height: Int,
    val playCount: Int = 0,
    val lastPositionMs: Long = 0L
) {
    val resolutionBadge: String
        get() = when {
            width >= 7680 || height >= 4320 -> "8K"
            width >= 3840 || height >= 2160 -> "4K"
            width >= 2560 || height >= 1440 -> "2K"
            width >= 1920 || height >= 1080 -> "1080p"
            height > 0 -> "${height}p"
            else -> "HD"
        }

    val resumeProgress: Float
        get() = if (durationMs > 0) (lastPositionMs.toFloat() / durationMs).coerceIn(0f, 1f) else 0f
}

data class VideoFolder(
    val id: String,
    val name: String,
    val videoCount: Int,
    val totalSizeBytes: Long,
    val previewUri: Uri?,
    val isAllVideos: Boolean = false
)

@Entity(tableName = "video_stats")
data class VideoStatsEntity(
    @PrimaryKey val videoId: Long,
    val playCount: Int = 0,
    val lastPositionMs: Long = 0L,
    val lastPlayedAt: Long = System.currentTimeMillis()
)

@Dao
interface VideoStatsDao {
    @Query("SELECT * FROM video_stats")
    suspend fun getAllStats(): List<VideoStatsEntity>

    @Query("SELECT * FROM video_stats WHERE videoId = :id")
    suspend fun getStats(id: Long): VideoStatsEntity?

    @Upsert
    suspend fun upsert(stats: VideoStatsEntity)
}
EOF

# 8. Data Layer: AppDatabase.kt
cat << 'EOF' > "$PROJECT_DIR/app/src/main/java/com/chroma/player/data/AppDatabase.kt"
package com.chroma.player.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(entities = [VideoStatsEntity::class], version = 1, exportSchema = false)
abstract class AppDatabase : RoomDatabase() {
    abstract fun videoStatsDao(): VideoStatsDao

    companion object {
        @Volatile
        private var INSTANCE: AppDatabase? = null

        fun getInstance(context: Context): AppDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    AppDatabase::class.java,
                    "chroma_player.db"
                ).build().also { INSTANCE = it }
            }
        }
    }
}
EOF

# 9. Data Layer: MediaScanner.kt
cat << 'EOF' > "$PROJECT_DIR/app/src/main/java/com/chroma/player/data/MediaScanner.kt"
package com.chroma.player.data

import android.content.ContentUris
import android.content.Context
import android.provider.MediaStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class MediaScanner(
    private val context: Context,
    private val statsDao: VideoStatsDao
) {
    suspend fun scanAllVideos(): List<VideoItem> = withContext(Dispatchers.IO) {
        val statsMap = statsDao.getAllStats().associateBy { it.videoId }
        val videos = mutableListOf<VideoItem>()

        val projection = arrayOf(
            MediaStore.Video.Media._ID,
            MediaStore.Video.Media.DISPLAY_NAME,
            MediaStore.Video.Media.BUCKET_ID,
            MediaStore.Video.Media.BUCKET_DISPLAY_NAME,
            MediaStore.Video.Media.DURATION,
            MediaStore.Video.Media.SIZE,
            MediaStore.Video.Media.DATE_ADDED,
            MediaStore.Video.Media.WIDTH,
            MediaStore.Video.Media.HEIGHT
        )

        val sortOrder = "${MediaStore.Video.Media.DATE_ADDED} DESC"

        context.contentResolver.query(
            MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
            projection,
            "${MediaStore.Video.Media.DURATION} > 0",
            null,
            sortOrder
        )?.use { cursor ->
            val idCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media._ID)
            val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.DISPLAY_NAME)
            val bucketIdCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.BUCKET_ID)
            val bucketNameCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.BUCKET_DISPLAY_NAME)
            val durationCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.DURATION)
            val sizeCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.SIZE)
            val dateCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.DATE_ADDED)
            val widthCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.WIDTH)
            val heightCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.HEIGHT)

            while (cursor.moveToNext()) {
                val id = cursor.getLong(idCol)
                val uri = ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, id)
                val stat = statsMap[id]

                videos.add(
                    VideoItem(
                        id = id,
                        uri = uri,
                        title = cursor.getString(nameCol)?.substringBeforeLast(".") ?: "Untitled",
                        folderId = cursor.getString(bucketIdCol) ?: "root",
                        folderName = cursor.getString(bucketNameCol) ?: "Internal Storage",
                        durationMs = cursor.getLong(durationCol),
                        sizeBytes = cursor.getLong(sizeCol),
                        dateAddedSec = cursor.getLong(dateCol),
                        width = cursor.getInt(widthCol),
                        height = cursor.getInt(heightCol),
                        playCount = stat?.playCount ?: 0,
                        lastPositionMs = stat?.lastPositionMs ?: 0L
                    )
                )
            }
        }
        videos
    }

    fun buildFolders(videos: List<VideoItem>): List<VideoFolder> {
        if (videos.isEmpty()) return emptyList()

        val allVideosFolder = VideoFolder(
            id = "ALL_VIDEOS",
            name = "All Videos",
            videoCount = videos.size,
            totalSizeBytes = videos.sumOf { it.sizeBytes },
            previewUri = videos.firstOrNull()?.uri,
            isAllVideos = true
        )

        val groupedFolders = videos
            .groupBy { it.folderId }
            .map { (bucketId, items) ->
                VideoFolder(
                    id = bucketId,
                    name = items.first().folderName,
                    videoCount = items.size,
                    totalSizeBytes = items.sumOf { it.sizeBytes },
                    previewUri = items.firstOrNull()?.uri
                )
            }
            .sortedBy { it.name.lowercase() }

        return listOf(allVideosFolder) + groupedFolders
    }

    fun sortVideos(videos: List<VideoItem>, option: SortOption): List<VideoItem> = when (option) {
        SortOption.DATE_NEWEST -> videos.sortedByDescending { it.dateAddedSec }
        SortOption.DATE_OLDEST -> videos.sortedBy { it.dateAddedSec }
        SortOption.SIZE_HIGH -> videos.sortedByDescending { it.sizeBytes }
        SortOption.SIZE_LOW -> videos.sortedBy { it.sizeBytes }
        SortOption.MOST_PLAYED -> videos.sortedWith(
            compareByDescending<VideoItem> { it.playCount }.thenByDescending { it.dateAddedSec }
        )
    }

    suspend fun recordPlay(videoId: Long) = withContext(Dispatchers.IO) {
        val existing = statsDao.getStats(videoId)
        statsDao.upsert(
            VideoStatsEntity(
                videoId = videoId,
                playCount = (existing?.playCount ?: 0) + 1,
                lastPositionMs = existing?.lastPositionMs ?: 0L,
                lastPlayedAt = System.currentTimeMillis()
            )
        )
    }

    suspend fun savePosition(videoId: Long, positionMs: Long) = withContext(Dispatchers.IO) {
        val existing = statsDao.getStats(videoId)
        statsDao.upsert(
            VideoStatsEntity(
                videoId = videoId,
                playCount = existing?.playCount ?: 1,
                lastPositionMs = positionMs,
                lastPlayedAt = System.currentTimeMillis()
            )
        )
    }
}
EOF

# 10. Player Layer: FilmicHdrShader.kt
cat << 'EOF' > "$PROJECT_DIR/app/src/main/java/com/chroma/player/player/FilmicHdrShader.kt"
package com.chroma.player.player

import android.content.Context
import android.opengl.GLES20
import androidx.media3.common.util.GlProgram
import androidx.media3.common.util.GlUtil
import androidx.media3.common.util.Size
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BaseGlShaderProgram
import androidx.media3.effect.GlEffect
import androidx.media3.effect.GlShaderProgram

@UnstableApi
class FilmicHdrEffect(private val intensity: Float = 0.75f) : GlEffect {
    override fun toGlShaderProgram(context: Context, useHdr: Boolean): GlShaderProgram {
        return FilmicHdrShaderProgram(intensity, useHdr)
    }
}

@UnstableApi
private class FilmicHdrShaderProgram(
    private val intensity: Float,
    useHdr: Boolean
) : BaseGlShaderProgram(useHdr, 1) {

    private val glProgram = GlProgram(VERTEX_SHADER, FRAGMENT_SHADER)

    override fun configure(inputWidth: Int, inputHeight: Int) = Size(inputWidth, inputHeight)

    override fun drawFrame(inputTexId: Int, presentationTimeUs: Long) {
        glProgram.use()
        glProgram.setSamplerTexIdUniform("uTexSampler", inputTexId, 0)
        glProgram.setFloatUniform("uIntensity", intensity)
        glProgram.setBufferAttribute(
            "aFramePosition",
            GlUtil.getNormalizedCoordinateBounds(),
            GlUtil.HOMOGENEOUS_COORDINATE_VECTOR_SIZE
        )
        glProgram.bindAttributesAndUniforms()
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
    }

    override fun release() {
        super.release()
        glProgram.delete()
    }

    companion object {
        private const val VERTEX_SHADER = """
            attribute vec4 aFramePosition;
            varying vec2 vTexCoord;
            void main() {
                gl_Position = aFramePosition;
                vTexCoord = vec2(aFramePosition.x * 0.5 + 0.5, aFramePosition.y * 0.5 + 0.5);
            }
        """

        private const val FRAGMENT_SHADER = """
            precision highp float;
            uniform sampler2D uTexSampler;
            uniform float uIntensity;
            varying vec2 vTexCoord;

            vec3 acesFilm(vec3 x) {
                float a = 2.51;
                float b = 0.03;
                float c = 2.43;
                float d = 0.59;
                float e = 0.14;
                return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
            }

            void main() {
                vec4 tex = texture2D(uTexSampler, vTexCoord);
                vec3 color = tex.rgb;

                vec3 linear = pow(max(color, vec3(0.0)), vec3(2.2));

                float luma = dot(linear, vec3(0.2126, 0.7152, 0.0722));
                float shadowLift = smoothstep(0.0, 0.25, luma);
                vec3 graded = linear * mix(1.18, 1.06, shadowLift);

                graded = acesFilm(graded * 1.12);

                float maxC = max(graded.r, max(graded.g, graded.b));
                float minC = min(graded.r, min(graded.g, graded.b));
                float sat = maxC - minC;
                float newLuma = dot(graded, vec3(0.2126, 0.7152, 0.0722));
                float vibranceBoost = 1.0 + (0.22 * (1.0 - sat));
                graded = mix(vec3(newLuma), graded, vibranceBoost);

                vec3 srgbOut = pow(clamp(graded, 0.0, 1.0), vec3(1.0 / 2.2));
                gl_FragColor = vec4(mix(color, srgbOut, uIntensity), tex.a);
            }
        """
    }
}
EOF

# 11. Player Layer: PlayerFactory.kt
cat << 'EOF' > "$PROJECT_DIR/app/src/main/java/com/chroma/player/player/PlayerFactory.kt"
package com.chroma.player.player

import android.content.Context
import android.media.audiofx.Equalizer
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer

@UnstableApi
object PlayerFactory {

    fun create(context: Context): ExoPlayer {
        val renderersFactory = DefaultRenderersFactory(context).apply {
            setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER)
            setEnableDecoderFallback(true)
        }

        val loadControl = DefaultLoadControl.Builder()
            .setBufferDurationsMs(
                15_000,
                50_000,
                1_500,
                3_000
            )
            .setPrioritizeTimeOverSizeThresholds(true)
            .build()

        val audioAttributes = AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
            .build()

        return ExoPlayer.Builder(context, renderersFactory)
            .setLoadControl(loadControl)
            .setAudioAttributes(audioAttributes, true)
            .setHandleAudioBecomingNoisy(true)
            .build()
    }
}

class AudioEqualizerController(audioSessionId: Int) {
    private val equalizer: Equalizer? = runCatching {
        Equalizer(0, audioSessionId).apply { enabled = false }
    }.getOrNull()

    val bandCount: Int get() = equalizer?.numberOfBands?.toInt() ?: 0
    val minLevel: Short get() = equalizer?.bandLevelRange?.get(0) ?: -1500
    val maxLevel: Short get() = equalizer?.bandLevelRange?.get(1) ?: 1500

    fun setEnabled(enabled: Boolean) {
        equalizer?.enabled = enabled
    }

    fun setBandLevel(band: Int, level: Short) {
        equalizer?.setBandLevel(band.toShort(), level.coerceIn(minLevel, maxLevel))
    }

    fun applyPreset(levels: List<Int>) {
        setEnabled(true)
        levels.forEachIndexed { index, millibels ->
            if (index < bandCount) setBandLevel(index, millibels.toShort())
        }
    }

    fun release() {
        equalizer?.release()
    }
}
EOF

# 12. UI Layer: HomeScreen.kt
cat << 'EOF' > "$PROJECT_DIR/app/src/main/java/com/chroma/player/ui/HomeScreen.kt"
package com.chroma.player.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.chroma.player.data.SortOption
import com.chroma.player.data.VideoFolder
import com.chroma.player.data.VideoItem
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FolderHomeScreen(
    folders: List<VideoFolder>,
    isLoading: Boolean,
    onFolderClick: (VideoFolder) -> Unit,
    onRefresh: () -> Unit
) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("CHROMA", fontWeight = FontWeight.Bold) },
                actions = {
                    IconButton(onClick = onRefresh) {
                        Icon(Icons.Rounded.Refresh, contentDescription = "Rescan Media")
                    }
                }
            )
        }
    ) { padding ->
        if (isLoading) {
            Box(Modifier.fillMaxSize().padding(padding), contentAlignment = Alignment.Center) {
                CircularProgressIndicator()
            }
        } else if (folders.isEmpty()) {
            Box(Modifier.fillMaxSize().padding(padding), contentAlignment = Alignment.Center) {
                Text("No videos found on device", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                items(folders, key = { it.id }) { folder ->
                    FolderCard(folder = folder, onClick = { onFolderClick(folder) })
                }
            }
        }
    }
}

@Composable
private fun FolderCard(folder: VideoFolder, onClick: () -> Unit) {
    val containerColor = if (folder.isAllVideos) {
        MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f)
    } else {
        MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f)
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(20.dp))
            .background(containerColor)
            .clickable(onClick = onClick)
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(64.dp)
                .clip(RoundedCornerShape(14.dp))
                .background(Color.Black.copy(alpha = 0.25f)),
            contentAlignment = Alignment.Center
        ) {
            if (folder.previewUri != null) {
                AsyncImage(
                    model = folder.previewUri,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
            }
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = 0.35f)),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = if (folder.isAllVideos) Icons.Rounded.VideoLibrary else Icons.Rounded.Folder,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier.size(28.dp)
                )
            }
        }

        Spacer(Modifier.width(16.dp))

        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = folder.name,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = "${folder.videoCount} videos · ${formatBytes(folder.totalSizeBytes)}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }

        Icon(
            imageVector = Icons.Rounded.ChevronRight,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FolderVideoListScreen(
    folderName: String,
    videos: List<VideoItem>,
    currentSort: SortOption,
    onSortChange: (SortOption) -> Unit,
    onBack: () -> Unit,
    onVideoClick: (VideoItem) -> Unit
) {
    var showSortSheet by remember { mutableStateOf(false) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(folderName, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back")
                    }
                },
                actions = {
                    IconButton(onClick = { showSortSheet = true }) {
                        Icon(Icons.Rounded.Sort, contentDescription = "Sort Videos")
                    }
                }
            )
        }
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            items(videos, key = { it.id }) { video ->
                VideoRowCard(video = video, onClick = { onVideoClick(video) })
            }
        }
    }

    if (showSortSheet) {
        ModalBottomSheet(onDismissRequest = { showSortSheet = false }) {
            Column(Modifier.padding(bottom = 24.dp)) {
                Text(
                    "Sort Videos",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 12.dp)
                )
                SortOption.entries.forEach { option ->
                    ListItem(
                        headlineContent = { Text(option.label) },
                        trailingContent = {
                            if (option == currentSort) {
                                Icon(Icons.Rounded.Check, contentDescription = null)
                            }
                        },
                        modifier = Modifier.clickable {
                            onSortChange(option)
                            showSortSheet = false
                        }
                    )
                }
            }
        }
    }
}

@Composable
private fun VideoRowCard(video: VideoItem, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f))
            .clickable(onClick = onClick)
            .padding(10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .width(124.dp)
                .height(74.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(Color.Black)
        ) {
            AsyncImage(
                model = video.uri,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
            Text(
                text = video.resolutionBadge,
                style = MaterialTheme.typography.labelSmall,
                color = Color.White,
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(6.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .background(Color.Black.copy(alpha = 0.65f))
                    .padding(horizontal = 6.dp, vertical = 2.dp)
            )
            if (video.resumeProgress > 0.02f) {
                LinearProgressIndicator(
                    progress = { video.resumeProgress },
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .height(3.dp)
                )
            }
        }

        Spacer(Modifier.width(12.dp))

        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = video.title,
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = FontWeight.Medium,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = "${formatDuration(video.durationMs)} · ${formatBytes(video.sizeBytes)}" +
                    if (video.playCount > 0) " · ${video.playCount} plays" else "",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

private fun formatBytes(bytes: Long): String {
    val mb = bytes / (1024.0 * 1024.0)
    return if (mb >= 1024) {
        String.format(Locale.US, "%.2f GB", mb / 1024.0)
    } else {
        String.format(Locale.US, "%.1f MB", mb)
    }
}

private fun formatDuration(ms: Long): String {
    val totalSec = ms / 1000
    val h = totalSec / 3600
    val m = (totalSec % 3600) / 60
    val s = totalSec % 60
    return if (h > 0) {
        String.format(Locale.US, "%d:%02d:%02d", h, m, s)
    } else {
        String.format(Locale.US, "%02d:%02d", m, s)
    }
}
EOF

# 13. UI Layer: PlayerScreen.kt
cat << 'EOF' > "$PROJECT_DIR/app/src/main/java/com/chroma/player/ui/PlayerScreen.kt"
package com.chroma.player.ui

import android.app.Activity
import android.content.pm.ActivityInfo
import android.view.ViewGroup
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import com.chroma.player.data.VideoItem
import com.chroma.player.player.AudioEqualizerController
import com.chroma.player.player.FilmicHdrEffect
import com.chroma.player.player.PlayerFactory
import kotlinx.coroutines.delay

@UnstableApi
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VideoPlayerScreen(
    video: VideoItem,
    resumeEnabled: Boolean = true,
    onSaveProgress: (videoId: Long, positionMs: Long) -> Unit,
    onIncrementPlayCount: (videoId: Long) -> Unit,
    onBack: () -> Unit
) {
    val context = LocalContext.current
    val activity = context as? Activity

    val exoPlayer = remember { PlayerFactory.create(context) }
    var eqController by remember { mutableStateOf<AudioEqualizerController?>(null) }

    var isPlaying by remember { mutableStateOf(true) }
    var currentPos by remember { mutableLongStateOf(0L) }
    var duration by remember { mutableLongStateOf(video.durationMs) }
    var controlsVisible by remember { mutableStateOf(true) }

    var isLocked by remember { mutableStateOf(false) }
    var showUnlockPill by remember { mutableStateOf(false) }

    var hdrEnhanced by remember { mutableStateOf(false) }
    var playbackSpeed by remember { mutableFloatStateOf(1.0f) }
    var resizeMode by remember { mutableIntStateOf(AspectRatioFrameLayout.RESIZE_MODE_FIT) }
    var nightMode by remember { mutableStateOf(false) }
    var loopPointA by remember { mutableStateOf<Long?>(null) }
    var loopPointB by remember { mutableStateOf<Long?>(null) }
    var showToolsSheet by remember { mutableStateOf(false) }
    var showResumeBanner by remember { mutableStateOf(resumeEnabled && video.lastPositionMs > 3000L) }

    DisposableEffect(Unit) {
        val window = activity?.window
        window?.colorMode = ActivityInfo.COLOR_MODE_HDR
        val insetsController = window?.let { WindowCompat.getInsetsController(it, it.decorView) }
        insetsController?.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        insetsController?.hide(WindowInsetsCompat.Type.systemBars())

        onIncrementPlayCount(video.id)

        exoPlayer.setMediaItem(MediaItem.fromUri(video.uri))
        exoPlayer.prepare()
        if (resumeEnabled && video.lastPositionMs > 3000L && video.lastPositionMs < video.durationMs * 0.95) {
            exoPlayer.seekTo(video.lastPositionMs)
        }
        exoPlayer.playWhenReady = true

        val listener = object : Player.Listener {
            override fun onIsPlayingChanged(playing: Boolean) {
                isPlaying = playing
                if (!playing) onSaveProgress(video.id, exoPlayer.currentPosition)
            }
            override fun onPlaybackStateChanged(state: Int) {
                if (state == Player.STATE_READY && eqController == null) {
                    eqController = AudioEqualizerController(exoPlayer.audioSessionId)
                }
                if (state == Player.STATE_ENDED) {
                    onSaveProgress(video.id, 0L)
                }
            }
        }
        exoPlayer.addListener(listener)

        onDispose {
            onSaveProgress(video.id, exoPlayer.currentPosition)
            eqController?.release()
            exoPlayer.release()
            window?.colorMode = ActivityInfo.COLOR_MODE_DEFAULT
            insetsController?.show(WindowInsetsCompat.Type.systemBars())
        }
    }

    LaunchedEffect(exoPlayer, loopPointA, loopPointB) {
        while (true) {
            currentPos = exoPlayer.currentPosition
            if (exoPlayer.duration > 0) duration = exoPlayer.duration
            val a = loopPointA
            val b = loopPointB
            if (a != null && b != null && currentPos >= b) {
                exoPlayer.seekTo(a)
            }
            delay(250)
        }
    }

    LaunchedEffect(controlsVisible, isLocked, showUnlockPill) {
        if (isLocked && showUnlockPill) {
            delay(3000)
            showUnlockPill = false
        } else if (!isLocked && controlsVisible && isPlaying) {
            delay(3500)
            controlsVisible = false
        }
    }

    LaunchedEffect(showResumeBanner) {
        if (showResumeBanner) {
            delay(4500)
            showResumeBanner = false
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black)
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null
            ) {
                if (isLocked) {
                    showUnlockPill = !showUnlockPill
                } else {
                    controlsVisible = !controlsVisible
                }
            }
    ) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx ->
                PlayerView(ctx).apply {
                    player = exoPlayer
                    useController = false
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                }
            },
            update = { view -> view.resizeMode = resizeMode }
        )

        if (nightMode) {
            Box(
                Modifier
                    .fillMaxSize()
                    .background(Color(0x33FF8C00))
            )
        }

        // LOCKED STATE: Only Unlock pill in top-left corner when tapped
        AnimatedVisibility(
            visible = isLocked && showUnlockPill,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.TopStart)
                .statusBarsPadding()
                .padding(16.dp)
        ) {
            FilledTonalButton(
                onClick = {
                    isLocked = false
                    showUnlockPill = false
                    controlsVisible = true
                },
                shape = CircleShape,
                colors = ButtonDefaults.filledTonalButtonColors(
                    containerColor = Color.Black.copy(alpha = 0.68f),
                    contentColor = Color.White
                )
            ) {
                Icon(Icons.Rounded.LockOpen, contentDescription = "Unlock", modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text("Unlock")
            }
        }

        // Resume ("Start where you left") pill
        AnimatedVisibility(
            visible = showResumeBanner && !isLocked,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.BottomStart)
                .padding(start = 20.dp, bottom = 120.dp)
        ) {
            Surface(
                shape = RoundedCornerShape(50),
                color = Color.Black.copy(alpha = 0.72f)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp)
                ) {
                    Text("Resumed where you left off", color = Color.White, style = MaterialTheme.typography.labelMedium)
                    Spacer(Modifier.width(10.dp))
                    Text(
                        text = "Start Over",
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.Bold,
                        style = MaterialTheme.typography.labelMedium,
                        modifier = Modifier.clickable {
                            exoPlayer.seekTo(0L)
                            showResumeBanner = false
                        }
                    )
                }
            }
        }

        // UNLOCKED GLASSMORPHIC CONTROLS
        AnimatedVisibility(
            visible = !isLocked && controlsVisible,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier.fillMaxSize()
        ) {
            Box(Modifier.fillMaxSize().padding(16.dp)) {
                // Top Bar
                Row(
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .fillMaxWidth()
                        .statusBarsPadding()
                        .clip(RoundedCornerShape(24.dp))
                        .background(Color.Black.copy(alpha = 0.58f))
                        .padding(horizontal = 8.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = Color.White)
                    }
                    Column(Modifier.weight(1f)) {
                        Text(
                            text = video.title,
                            color = Color.White,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "${video.resolutionBadge}${if (hdrEnhanced) " · Filmic HDR" else ""}",
                            color = Color.White.copy(alpha = 0.75f),
                            style = MaterialTheme.typography.labelSmall
                        )
                    }
                    IconButton(onClick = {
                        isLocked = true
                        controlsVisible = false
                        showUnlockPill = false
                    }) {
                        Icon(Icons.Rounded.Lock, contentDescription = "Lock Screen", tint = Color.White)
                    }
                    IconButton(onClick = { showToolsSheet = true }) {
                        Icon(Icons.Rounded.Tune, contentDescription = "Player Tools", tint = Color.White)
                    }
                }

                // Bottom Floating Glass Pill
                Column(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .clip(RoundedCornerShape(28.dp))
                        .background(Color.Black.copy(alpha = 0.62f))
                        .padding(horizontal = 16.dp, vertical = 10.dp)
                ) {
                    Slider(
                        value = if (duration > 0) currentPos.toFloat() / duration else 0f,
                        onValueChange = { fraction -> exoPlayer.seekTo((fraction * duration).toLong()) }
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        TextButton(onClick = {
                            playbackSpeed = when (playbackSpeed) {
                                1.0f -> 1.25f
                                1.25f -> 1.5f
                                1.5f -> 2.0f
                                else -> 1.0f
                            }
                            exoPlayer.setPlaybackSpeed(playbackSpeed)
                        }) {
                            Text("${playbackSpeed}x", color = Color.White, fontWeight = FontWeight.Bold)
                        }

                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(onClick = { exoPlayer.seekTo((currentPos - 10_000).coerceAtLeast(0)) }) {
                                Icon(Icons.Rounded.Replay10, contentDescription = "-10s", tint = Color.White)
                            }
                            IconButton(
                                onClick = { if (isPlaying) exoPlayer.pause() else exoPlayer.play() },
                                modifier = Modifier
                                    .size(52.dp)
                                    .clip(CircleShape)
                                    .background(Color.White.copy(alpha = 0.18f))
                            ) {
                                Icon(
                                    imageVector = if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                    contentDescription = "Play/Pause",
                                    tint = Color.White,
                                    modifier = Modifier.size(32.dp)
                                )
                            }
                            IconButton(onClick = { exoPlayer.seekTo((currentPos + 10_000).coerceAtMost(duration)) }) {
                                Icon(Icons.Rounded.Forward10, contentDescription = "+10s", tint = Color.White)
                            }
                        }

                        IconButton(onClick = {
                            resizeMode = when (resizeMode) {
                                AspectRatioFrameLayout.RESIZE_MODE_FIT -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                                AspectRatioFrameLayout.RESIZE_MODE_ZOOM -> AspectRatioFrameLayout.RESIZE_MODE_FILL
                                else -> AspectRatioFrameLayout.RESIZE_MODE_FIT
                            }
                        }) {
                            Icon(Icons.Rounded.AspectRatio, contentDescription = "Aspect Ratio", tint = Color.White)
                        }
                    }
                }
            }
        }
    }

    if (showToolsSheet) {
        ModalBottomSheet(onDismissRequest = { showToolsSheet = false }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 12.dp)
                    .padding(bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Text("Playback & Enhancements", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(Modifier.weight(1f)) {
                        Text("Filmic HDR Enhancement", fontWeight = FontWeight.Medium)
                        Text(
                            "ACES tone mapping + shadow recovery for true color depth",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Switch(
                        checked = hdrEnhanced,
                        onCheckedChange = { enabled ->
                            hdrEnhanced = enabled
                            val pos = exoPlayer.currentPosition
                            val wasPlaying = exoPlayer.isPlaying
                            exoPlayer.stop()
                            exoPlayer.setVideoEffects(
                                if (enabled) listOf(FilmicHdrEffect(0.75f)) else emptyList()
                            )
                            exoPlayer.prepare()
                            exoPlayer.seekTo(pos)
                            exoPlayer.playWhenReady = wasPlaying
                        }
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Night Mode (Warm Filter)", fontWeight = FontWeight.Medium)
                    Switch(checked = nightMode, onCheckedChange = { nightMode = it })
                }

                Text("Equalizer", fontWeight = FontWeight.Medium)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    AssistChip(onClick = { eqController?.applyPreset(listOf(0, 0, 0, 0, 0)) }, label = { Text("Flat") })
                    AssistChip(onClick = { eqController?.applyPreset(listOf(600, 300, 0, 200, 400)) }, label = { Text("Cinema") })
                    AssistChip(onClick = { eqController?.applyPreset(listOf(-200, 200, 500, 400, 100)) }, label = { Text("Vocal") })
                    AssistChip(onClick = { eqController?.applyPreset(listOf(800, 500, 0, 0, 200)) }, label = { Text("Bass") })
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = { loopPointA = currentPos }) {
                        Text(if (loopPointA == null) "Set A" else "A Set")
                    }
                    OutlinedButton(onClick = { loopPointB = currentPos }) {
                        Text(if (loopPointB == null) "Set B" else "B Set")
                    }
                    if (loopPointA != null || loopPointB != null) {
                        TextButton(onClick = { loopPointA = null; loopPointB = null }) {
                            Text("Clear Loop")
                        }
                    }
                }
            }
        }
    }
}
EOF

# 14. MainActivity.kt
cat << 'EOF' > "$PROJECT_DIR/app/src/main/java/com/chroma/player/MainActivity.kt"
package com.chroma.player

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.OptIn
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.media3.common.util.UnstableApi
import com.chroma.player.data.*
import com.chroma.player.ui.FolderHomeScreen
import com.chroma.player.ui.FolderVideoListScreen
import com.chroma.player.ui.VideoPlayerScreen
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme()) {
                Surface(modifier = Modifier.fillMaxSize()) {
                    ChromaApp()
                }
            }
        }
    }
}

@OptIn(UnstableApi::class)
@Composable
fun ChromaApp() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    val scanner = remember {
        val db = AppDatabase.getInstance(context)
        MediaScanner(context, db.videoStatsDao())
    }

    val requiredPermission = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        Manifest.permission.READ_MEDIA_VIDEO
    } else {
        Manifest.permission.READ_EXTERNAL_STORAGE
    }

    var hasPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, requiredPermission) == PackageManager.PERMISSION_GRANTED
        )
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        hasPermission = granted
    }

    var allVideos by remember { mutableStateOf<List<VideoItem>>(emptyList()) }
    var folders by remember { mutableStateOf<List<VideoFolder>>(emptyList()) }
    var isLoading by remember { mutableStateOf(false) }

    var selectedFolder by remember { mutableStateOf<VideoFolder?>(null) }
    var currentSort by remember { mutableStateOf(SortOption.DATE_NEWEST) }
    var activeVideo by remember { mutableStateOf<VideoItem?>(null) }

    fun reloadMedia() {
        scope.launch {
            isLoading = true
            val scanned = scanner.scanAllVideos()
            allVideos = scanned
            folders = scanner.buildFolders(scanned)
            isLoading = false
        }
    }

    LaunchedEffect(hasPermission) {
        if (hasPermission) {
            reloadMedia()
        } else {
            permissionLauncher.launch(requiredPermission)
        }
    }

    if (!hasPermission) {
        Column(
            modifier = Modifier.fillMaxSize().padding(24.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text("Storage Permission Required", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(8.dp))
            Text("Chroma Player needs access to scan videos stored on your device.")
            Spacer(Modifier.height(20.dp))
            Button(onClick = { permissionLauncher.launch(requiredPermission) }) {
                Text("Grant Video Access")
            }
        }
        return
    }

    val playingVideo = activeVideo
    val openedFolder = selectedFolder

    when {
        playingVideo != null -> {
            BackHandler {
                activeVideo = null
                reloadMedia()
            }
            VideoPlayerScreen(
                video = playingVideo,
                resumeEnabled = true,
                onSaveProgress = { id, pos ->
                    scope.launch { scanner.savePosition(id, pos) }
                },
                onIncrementPlayCount = { id ->
                    scope.launch { scanner.recordPlay(id) }
                },
                onBack = {
                    activeVideo = null
                    reloadMedia()
                }
            )
        }

        openedFolder != null -> {
            BackHandler {
                selectedFolder = null
            }
            val folderVideos = remember(allVideos, openedFolder, currentSort) {
                val filtered = if (openedFolder.isAllVideos) {
                    allVideos
                } else {
                    allVideos.filter { it.folderId == openedFolder.id }
                }
                scanner.sortVideos(filtered, currentSort)
            }

            FolderVideoListScreen(
                folderName = openedFolder.name,
                videos = folderVideos,
                currentSort = currentSort,
                onSortChange = { currentSort = it },
                onBack = { selectedFolder = null },
                onVideoClick = { video -> activeVideo = video }
            )
        }

        else -> {
            FolderHomeScreen(
                folders = folders,
                isLoading = isLoading,
                onFolderClick = { folder ->
                    currentSort = SortOption.DATE_NEWEST
                    selectedFolder = folder
                },
                onRefresh = { reloadMedia() }
            )
        }
    }
}
EOF

# 15. GitHub Actions APK Builder (.github/workflows/build.yml)
cat << 'EOF' > "$PROJECT_DIR/.github/workflows/build.yml"
name: Build Chroma Player APK

on:
  push:
    branches: [ main, master ]
  workflow_dispatch:

jobs:
  build:
    runs-on: ubuntu-latest

    steps:
      - name: Checkout code
        uses: actions/checkout@v4

      - name: Set up JDK 17
        uses: actions/setup-java@v4
        with:
          java-version: '17'
          distribution: 'temurin'

      - name: Setup Gradle
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.11.1'

      - name: Build Debug APK
        run: gradle assembleDebug --stacktrace

      - name: Upload APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: ChromaPlayer-debug-apk
          path: app/build/outputs/apk/debug/app-debug.apk
EOF

echo ""
echo "✅ ChromaPlayer project generated successfully in ./$PROJECT_DIR"
