<template>
  <div class="wallpaper-setting">
    <div class="title">{{ $t('wallpaperTitle') }}</div>
    <div class="field">
      <span class="field-label">{{ $t('wallpaperPc') }}</span>
      <el-input v-model="form.urlPc" class="url-input" clearable placeholder="" @keyup.enter="save"/>
      <img v-if="previewPc" class="preview" :src="previewPc" alt="" referrerpolicy="no-referrer"
           @load="previewError = false" @error="previewError = true"/>
    </div>
    <div class="field">
      <span class="field-label">{{ $t('wallpaperMobile') }}</span>
      <el-input v-model="form.urlMobile" class="url-input" clearable placeholder="" @keyup.enter="save"/>
      <img v-if="previewMobile" class="preview preview-mobile" :src="previewMobile" alt="" referrerpolicy="no-referrer"
           @load="previewError = false" @error="previewError = true"/>
    </div>
    <div v-if="urlInvalid" class="hint error">{{ $t('wallpaperUrlInvalid') }}</div>
    <div v-else-if="previewError" class="hint error">{{ $t('wallpaperPreviewFail') }}</div>
    <div class="slider-row">
      <span class="slider-label">{{ $t('wallpaperOpacity') }}</span>
      <el-slider v-model="form.opacity" :min="0" :max="100" :step="1" class="slider"/>
      <span class="slider-value">{{ form.opacity }}%</span>
    </div>
    <div class="actions">
      <el-button type="primary" :loading="saving" :disabled="urlInvalid" @click="save">{{ $t('save') }}</el-button>
      <el-button :loading="clearing" :disabled="clearDisabled" @click="clear">{{ $t('wallpaperClear') }}</el-button>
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

const form = reactive({urlPc: '', urlMobile: '', opacity: WALLPAPER_DEFAULT_OPACITY})
// 已保存到账号的设置；离开页面时用它恢复，丢弃未保存的预览。
const saved = reactive({urlPc: '', urlMobile: '', opacity: WALLPAPER_DEFAULT_OPACITY})
const saving = ref(false)
const clearing = ref(false)
const previewError = ref(false)
let loaded = false

const trimmedPc = computed(() => form.urlPc.trim())
const trimmedMobile = computed(() => form.urlMobile.trim())
const urlInvalid = computed(() =>
  (!!trimmedPc.value && !isValidWallpaperUrl(trimmedPc.value)) ||
  (!!trimmedMobile.value && !isValidWallpaperUrl(trimmedMobile.value)))
const previewPc = computed(() => isValidWallpaperUrl(trimmedPc.value) ? trimmedPc.value : '')
const previewMobile = computed(() => isValidWallpaperUrl(trimmedMobile.value) ? trimmedMobile.value : '')
const clearDisabled = computed(() => !saved.urlPc && !saved.urlMobile && !form.urlPc && !form.urlMobile)

// 实时预览：链接合法时立即应用到整个界面，清空时恢复默认；不合法时保持原样不破坏界面。
watch([() => form.urlPc, () => form.urlMobile, () => form.opacity], () => {
  if (!loaded || urlInvalid.value) return
  previewError.value = false
  applyWallpaper({urlPc: trimmedPc.value, urlMobile: trimmedMobile.value, opacity: form.opacity})
})

onMounted(async () => {
  try {
    const data = await getWallpaper()
    saved.urlPc = data?.urlPc || data?.url || ''
    saved.urlMobile = data?.urlMobile || ''
    saved.opacity = normalizeOpacity(data?.opacity)
    form.urlPc = saved.urlPc
    form.urlMobile = saved.urlMobile
    form.opacity = saved.opacity
  } catch (e) {
    // 读取失败保持默认空白，不打扰用户。
  } finally {
    loaded = true
  }
})

onBeforeUnmount(() => {
  applyWallpaper({urlPc: saved.urlPc, urlMobile: saved.urlMobile, opacity: saved.opacity})
})

async function save() {
  if (saving.value || urlInvalid.value) return
  saving.value = true
  try {
    const data = await setWallpaper({urlPc: trimmedPc.value, urlMobile: trimmedMobile.value, opacity: form.opacity})
    saved.urlPc = data?.urlPc || ''
    saved.urlMobile = data?.urlMobile || ''
    saved.opacity = normalizeOpacity(data?.opacity)
    form.urlPc = saved.urlPc
    form.urlMobile = saved.urlMobile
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
    await setWallpaper({urlPc: '', urlMobile: '', opacity: WALLPAPER_DEFAULT_OPACITY})
    saved.urlPc = ''
    saved.urlMobile = ''
    saved.opacity = WALLPAPER_DEFAULT_OPACITY
    form.urlPc = ''
    form.urlMobile = ''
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


  .field {
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 100%;

    .field-label {
      font-size: 14px;
      font-weight: bold;
    }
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

    &.preview-mobile {
      max-width: 200px;
      aspect-ratio: 9 / 16;
    }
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
