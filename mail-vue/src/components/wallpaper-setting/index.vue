<template>
  <div class="wallpaper-setting">
    <div class="title">{{ $t('wallpaperTitle') }}</div>
    <div class="desc">{{ $t('wallpaperDesc') }}</div>
    <el-input
        v-model="form.url"
        class="url-input"
        clearable
        :placeholder="$t('wallpaperUrlPlaceholder')"
        @keyup.enter="save"
    />
    <div v-if="urlInvalid" class="hint error">{{ $t('wallpaperUrlInvalid') }}</div>
    <div v-else-if="previewError" class="hint error">{{ $t('wallpaperPreviewFail') }}</div>
    <img
        v-if="previewUrl"
        class="preview"
        :src="previewUrl"
        alt=""
        referrerpolicy="no-referrer"
        @load="previewError = false"
        @error="previewError = true"
    />
    <div class="slider-row">
      <span class="slider-label">{{ $t('wallpaperOpacity') }}</span>
      <el-slider v-model="form.opacity" :min="0" :max="100" :step="1" class="slider"/>
      <span class="slider-value">{{ form.opacity }}%</span>
    </div>
    <div class="actions">
      <el-button type="primary" :loading="saving" :disabled="urlInvalid" @click="save">{{ $t('save') }}</el-button>
      <el-button :loading="clearing" :disabled="!saved.url && !form.url" @click="clear">{{ $t('wallpaperClear') }}</el-button>
    </div>
  </div>
</template>

<script setup>
import {computed, onBeforeUnmount, onMounted, reactive, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {getWallpaper, setWallpaper} from '@/request/wallpaper.js'
import {
  applyWallpaper,
  clearWallpaper,
  isValidWallpaperUrl,
  normalizeOpacity,
  WALLPAPER_DEFAULT_OPACITY
} from '@/wallpaper/wallpaper.js'

const {t} = useI18n()

const form = reactive({url: '', opacity: WALLPAPER_DEFAULT_OPACITY})
// 已保存到账号的设置；离开页面时用它恢复，丢弃未保存的预览。
const saved = reactive({url: '', opacity: WALLPAPER_DEFAULT_OPACITY})
const saving = ref(false)
const clearing = ref(false)
const previewError = ref(false)
let loaded = false

const trimmedUrl = computed(() => form.url.trim())
const urlInvalid = computed(() => !!trimmedUrl.value && !isValidWallpaperUrl(trimmedUrl.value))
const previewUrl = computed(() => isValidWallpaperUrl(trimmedUrl.value) ? trimmedUrl.value : '')

// 实时预览：链接合法时立即应用到整个界面，清空时恢复默认；不合法时保持原样不破坏界面。
watch([() => form.url, () => form.opacity], () => {
  if (!loaded) return
  previewError.value = false
  if (!trimmedUrl.value) {
    clearWallpaper()
  } else if (isValidWallpaperUrl(trimmedUrl.value)) {
    applyWallpaper({url: trimmedUrl.value, opacity: form.opacity})
  }
})

onMounted(async () => {
  try {
    const data = await getWallpaper()
    saved.url = data?.url || ''
    saved.opacity = normalizeOpacity(data?.opacity)
    form.url = saved.url
    form.opacity = saved.opacity
  } catch (e) {
    // 读取失败保持默认空白，不打扰用户。
  } finally {
    loaded = true
  }
})

onBeforeUnmount(() => {
  applyWallpaper({url: saved.url, opacity: saved.opacity})
})

async function save() {
  if (saving.value || urlInvalid.value) return
  saving.value = true
  try {
    const data = await setWallpaper({url: trimmedUrl.value, opacity: form.opacity})
    saved.url = data?.url || ''
    saved.opacity = normalizeOpacity(data?.opacity)
    form.url = saved.url
    form.opacity = saved.opacity
    applyWallpaper(saved)
    ElMessage({message: t('saveSuccessMsg'), type: 'success', plain: true})
  } catch (e) {
    // 错误提示由 axios 拦截器统一弹出。
  } finally {
    saving.value = false
  }
}

async function clear() {
  if (clearing.value) return
  clearing.value = true
  try {
    await setWallpaper({url: '', opacity: WALLPAPER_DEFAULT_OPACITY})
    saved.url = ''
    saved.opacity = WALLPAPER_DEFAULT_OPACITY
    form.url = ''
    form.opacity = WALLPAPER_DEFAULT_OPACITY
    clearWallpaper()
    ElMessage({message: t('saveSuccessMsg'), type: 'success', plain: true})
  } catch (e) {
    // 错误提示由 axios 拦截器统一弹出。
  } finally {
    clearing.value = false
  }
}
</script>

<style scoped lang="scss">
.wallpaper-setting {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-bottom: 40px;
  align-items: flex-start;
  width: 100%;
  max-width: 520px;

  .title {
    font-size: 18px;
    font-weight: bold;
  }

  .desc {
    font-size: 14px;
    color: var(--regular-text-color);
  }

  .url-input {
    width: 100%;
  }

  .hint {
    font-size: 13px;

    &.error {
      color: var(--el-color-danger);
    }
  }

  .preview {
    width: 100%;
    max-height: 180px;
    object-fit: cover;
    border-radius: 8px;
    border: 1px solid var(--el-border-color);
  }

  .slider-row {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    font-size: 14px;

    .slider-label {
      font-weight: bold;
      white-space: nowrap;
    }

    .slider {
      flex: 1;
    }

    .slider-value {
      width: 44px;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
  }

  .actions {
    display: flex;
    gap: 10px;
  }
}
</style>
