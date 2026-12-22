import logger from '@/utils/logger'
import { useMemo, useEffect, useRef, useReducer, useCallback, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useLocaleContext } from '@/hooks/useLocaleContext';
import { useImageProcessor } from '../hooks/useImageProcessor';
import { exportProcessedBlob } from '../utils/imageProcessor';
import { LAYOUT_TOKENS, COLORS } from '../constants/design-tokens';
import Preview from './editor/Preview';
import ExportPanel from './editor/ExportPanel';
import PaletteManager from './editor/PaletteManager';
import Adjustments from './editor/Adjustments';
import { usePaletteStorage } from '../hooks/usePaletteStorage';
import { buildCustomPaletteLibraryFilename } from '../utils/constants';
import { clampZoom, snapZoom } from '../utils/zoom-utils';

function Editor({ image, fixedOutput: requestedFixedOutput, initialPreset = null, title, mobileFlow = false }) {
  const { t } = useTranslation()
  const { currentLocale } = useLocaleContext()
  const location = useLocation()
  const IS_E2E = String(import.meta.env.VITE_E2E) === '1'
  const fixedOutput = useMemo(() => {
    const width = Number(requestedFixedOutput?.width)
    const height = Number(requestedFixedOutput?.height)
    if (width !== height || ![16, 32].includes(width)) return null
    return { width, height }
  }, [requestedFixedOutput?.height, requestedFixedOutput?.width])
  const defaultPixelSize = Number(initialPreset?.pixelSize) > 0 ? Number(initialPreset.pixelSize) : 1
  const defaultPalette = typeof initialPreset?.palette === 'string' ? initialPreset.palette : 'none'
  const initial = {
    pixelSize: defaultPixelSize,
    brightness: 0,
    contrast: 0,
    saturation: 0,
    palette: defaultPalette,
    dither: Boolean(initialPreset?.dither),
    zoom: 1,
    showGrid: false,
    exportFormat: 'png',
    quality: 0.92,
    autoPalette: false,
    paletteSize: 16,
    exportSize: fixedOutput ? 'pixel' : 'source',
    colorDistance: 'rgb',
    transparentBG: true,
    gridColor: '#475569',
    outputFit: 'cover',
    // UI state managed in reducer
    compact: false,
    imgDim: { w: 0, h: 0 },
    readySrc: null,
  };

  function reducer(state, action) {
    switch (action.type) {
      case 'SET':
        return { ...state, [action.field]: action.value };
      case 'RESET_SLIDERS':
        return {
          ...state,
          pixelSize: defaultPixelSize,
          ...(initialPreset ? { palette: defaultPalette, dither: Boolean(initialPreset.dither) } : {}),
          brightness: 0,
          contrast: 0,
          saturation: 0,
          outputFit: 'cover',
        };
      default:
        return state;
    }
  }

  const [state, dispatch] = useReducer(reducer, initial);
  const [errorMsg, setErrorMsg] = useState('')
  const [hasDownloaded, setHasDownloaded] = useState(false)
  const previewRef = useRef(null);
  const fileInputRef = useRef(null);
  const manualZoomRef = useRef(false)
  const {
    palettes: customPalettes,
    upsertPalette,
    deletePalette,
    clearAllPalettes,
    renamePalette,
    exportPaletteLibrary,
    importPaletteLibrary,
  } = usePaletteStorage();

  // 限制最大文件大小（MB）
  const MAX_FILE_MB = 10;

  const imageSettings = useMemo(() => ({
    pixelSize: state.pixelSize,
    brightness: state.brightness,
    contrast: state.contrast,
    saturation: state.saturation,
    palette: state.palette,
    dither: state.dither,
    autoPalette: state.autoPalette,
    paletteSize: state.paletteSize,
    colorDistance: state.colorDistance,
    outputWidth: fixedOutput?.width || 0,
    outputHeight: fixedOutput?.height || 0,
    outputFit: state.outputFit,
    paletteFingerprint: JSON.stringify(customPalettes),
  }), [state.pixelSize, state.brightness, state.contrast, state.saturation, state.palette, state.dither, state.autoPalette, state.paletteSize, state.colorDistance, state.outputFit, fixedOutput?.width, fixedOutput?.height, customPalettes]);

  const { processedImage, isProcessing } = useImageProcessor(state.readySrc, imageSettings);
  const canDownload = Boolean(processedImage);

  useEffect(() => {
    dispatch({ type: 'SET', field: 'exportSize', value: fixedOutput ? 'pixel' : 'source' })
  }, [fixedOutput])

  // Auto-compact based on viewport height
  useEffect(() => {
    const evaluate = () => dispatch({ type: 'SET', field: 'compact', value: window.innerHeight <= 900 });
    evaluate();
    window.addEventListener('resize', evaluate);
    return () => window.removeEventListener('resize', evaluate);
  }, []);

  // 计算缩放以完整放入容器，留出内边距余量
  const fitToScreenDims = useCallback((iw, ih, options = {}) => {
    const { force = false } = options
    const container = previewRef.current;
    if (!container || !iw || !ih) return;
    if (manualZoomRef.current && !force) return
    const cs = getComputedStyle(container);
    const px = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const py = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    const cw = Math.max(1, (container.clientWidth || 1) - px);
    const ch = Math.max(1, (container.clientHeight || 1) - py);
    const scale = Math.min(cw / iw, ch / ih);
    const fittedZoom = scale >= 1 ? clampZoom(scale) : snapZoom(scale, 'down')
    dispatch({ type: 'SET', field: 'zoom', value: fittedZoom });
  }, []);

  const handleZoomChange = useCallback((value) => {
    manualZoomRef.current = true
    dispatch({ type: 'SET', field: 'zoom', value: snapZoom(value) })
  }, [])

  // 不再依赖 <img> 的 onload 测量，统一使用解码得到的尺寸 + 容器尺寸自适应

  // 观察容器尺寸变化，保持始终完整展示 - 添加防抖避免频繁重新计算
  useEffect(() => {
    const el = previewRef.current;
    if (!el) return;

    let resizeTimeout;
    const ro = new ResizeObserver(() => {
      // 防抖处理，避免频繁重新计算缩放导致闪烁
      clearTimeout(resizeTimeout);
      resizeTimeout = setTimeout(() => {
        if (state.imgDim.w && state.imgDim.h) {
          fitToScreenDims(
            fixedOutput?.width || state.imgDim.w,
            fixedOutput?.height || state.imgDim.h,
          );
        }
      }, 100); // 100ms防抖
    });

    ro.observe(el);
    return () => {
      clearTimeout(resizeTimeout);
      ro.disconnect();
    };
  }, [state.imgDim.w, state.imgDim.h, fitToScreenDims, fixedOutput?.height, fixedOutput?.width]);

  // 修复：只在图片首次加载时重置滚动位置，避免在处理过程中强制移动滚动
  useEffect(() => {
    const el = previewRef.current;
    if (!el) return;
    // 只在首次加载图片时重置滚动位置
    if (state.readySrc && !processedImage) {
      el.scrollLeft = 0;
      el.scrollTop = 0;
    }
  }, [state.readySrc, processedImage]);

  // 统一处理文件列表（PNG/JPG，大小≤10MB）
  const handleFiles = useCallback((fileList) => {
    const file = fileList?.[0];
    if (!file) return;
    setErrorMsg('');
    if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) {
      setErrorMsg(t('errors.onlyPngJpg'));
      return;
    }
    const maxBytes = MAX_FILE_MB * 1024 * 1024;
    if (file.size > maxBytes) {
      setErrorMsg(t('errors.maxFile', { mb: MAX_FILE_MB }));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const src = reader.result;
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      const onReady = async () => {
        try { await img.decode(); } catch (e) { logger.error(e); }
        const iw = img.naturalWidth || 1;
        const ih = img.naturalHeight || 1;
        manualZoomRef.current = false
        dispatch({ type: 'SET', field: 'imgDim', value: { w: iw, h: ih } });
        fitToScreenDims(fixedOutput?.width || iw, fixedOutput?.height || ih, { force: true });
        dispatch({ type: 'SET', field: 'readySrc', value: src });
      };
      if (img.complete) onReady(); else img.onload = onReady;
    };
    reader.readAsDataURL(file);
  }, [t, dispatch, fitToScreenDims, fixedOutput?.height, fixedOutput?.width]);

  // 监听全局粘贴事件（仅当已进入编辑器时，避免与首页 ToolSection 重复）
  useEffect(() => {
    if (!image) return;
    const onPaste = (e) => {
      const files = Array.from(e.clipboardData?.files || []);
      if (files.length) {
        e.preventDefault();
        handleFiles(files);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [image, handleFiles]);

  // 等图片解码完成后再开始处理，避免“过早预览/拟合”的闪动
  useEffect(() => {
    dispatch({ type: 'SET', field: 'readySrc', value: null });
    if (!image) return;
    const i = new Image();
    i.decoding = 'async';
    i.src = image;
    const onReady = async () => {
      try { await i.decode(); } catch (e) { if (import.meta.env.DEV) logger.error('Image decode failed', e); }
      const iw = i.naturalWidth || 1;
      const ih = i.naturalHeight || 1;
      manualZoomRef.current = false
      dispatch({ type: 'SET', field: 'imgDim', value: { w: iw, h: ih } });
      fitToScreenDims(fixedOutput?.width || iw, fixedOutput?.height || ih, { force: true });
      dispatch({ type: 'SET', field: 'readySrc', value: image });
    };
    if (i.complete) onReady(); else i.onload = onReady;
    return () => { i.onload = null; };
  }, [image, fitToScreenDims, fixedOutput?.height, fixedOutput?.width]);

  // 拖拽支持：阻止默认并读取文件
  const onDragOver = (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; };
  const onDrop = (e) => {
    e.preventDefault();
    const files = e.dataTransfer?.files;
    if (files && files.length) handleFiles(files);
  };

  // 触发上传
  const triggerUpload = () => {
    fileInputRef.current?.click();
  };

  // 处理文件选择：复用 handleFiles
  const onFileSelected = (e) => {
    handleFiles(e.target.files);
    // 重置 input 以便重复选择相同文件
    e.target.value = '';
  };

  const downloadImage = async () => {
    if (!processedImage) return;
    const blob = await exportProcessedBlob(processedImage, {
      format: state.exportFormat,
      size: state.exportSize,
      quality: state.quality,
      transparentBG: state.transparentBG,
      showGrid: state.showGrid,
      gridColor: state.gridColor,
    });
    if (!blob) return
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const multiplier = state.exportSize === 'double' ? 2 : state.exportSize === 'quad' ? 4 : 1
    link.download = fixedOutput
      ? `pixel-art-${fixedOutput.width * multiplier}x${fixedOutput.height * multiplier}.${state.exportFormat}`
      : `pixel-art-${state.exportSize}.${state.exportFormat}`;
    link.href = url;
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click();
    link.remove()
    setHasDownloaded(true)
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  useEffect(() => {
    setHasDownloaded(false)
  }, [image])

  const editorContentSlug = useMemo(() => {
    const cleaned = String(location.pathname || '').replace(/^\/+|\/+$/g, '')
    if (!cleaned) return 'home'
    const parts = cleaned.split('/')
    return parts[parts.length - 1] || 'home'
  }, [location.pathname])

  const postDownloadSpriteUrl = `https://sprite.pixelartvillage.org/?utm_source=pixelartvillage&utm_medium=editor&utm_campaign=post_download&utm_content=${encodeURIComponent(editorContentSlug)}`

  const handleExportPaletteLibrary = useCallback(() => ({
    fileName: buildCustomPaletteLibraryFilename(),
    json: exportPaletteLibrary(),
  }), [exportPaletteLibrary])

  if (!image && !IS_E2E) return null;

  const layout = state.compact ? LAYOUT_TOKENS.compact : LAYOUT_TOKENS.normal;
  const panelHeight = mobileFlow
    ? (state.compact ? 'h-auto lg:h-[60vh]' : 'h-auto lg:h-[70vh]')
    : layout.height;
  const previewDimensions = fixedOutput
    ? { w: fixedOutput.width, h: fixedOutput.height }
    : state.imgDim

  const handleClearAllPalettes = () => {
    const resetActivePalette = customPalettes.some((palette) => palette.name === state.palette)
    clearAllPalettes()
    if (resetActivePalette) {
      dispatch({ type: 'SET', field: 'palette', value: 'none' })
    }
  }

  const handleRenamePalette = (oldName, nextName) => {
    const didRename = renamePalette(oldName, nextName)
    if (didRename && state.palette === oldName) {
      dispatch({ type: 'SET', field: 'palette', value: nextName })
    }
  }

  return (
    <section id="editor" className="py-8 bg-white">
      <div className="container mx-auto px-4">
        <div className={`${COLORS.background} ${layout.padding} rounded-xl border ${COLORS.border}`}>
          <h2 className={`${layout.titleSize} font-bold text-center ${layout.titleMargin}`}>{title || t('editor.title')}</h2>
          {errorMsg && (
            <p className="mt-2 text-center text-sm text-red-600" role="alert" aria-live="polite">{errorMsg}</p>
          )}
          <div className={`grid grid-cols-1 lg:grid-cols-2 ${layout.gap}`}>
            {/* 预览区域 */}
            <div className="space-y-4">
              <div className={panelHeight} onDragOver={onDragOver} onDrop={onDrop}>
                <Preview
                  previewRef={previewRef}
                  processedImage={processedImage || state.readySrc || ''}
                  zoom={state.zoom}
                  pixelSize={state.pixelSize}
                  showGrid={state.showGrid}
                  gridColor={state.gridColor}
                  isProcessing={isProcessing || !state.readySrc}
                  imgDim={previewDimensions}
                  fixedOutput={fixedOutput}
                  mobileFlow={mobileFlow}
                />
              </div>
              <div className="flex gap-3">
                <button
                  onClick={downloadImage}
                  disabled={!canDownload || isProcessing}
                  className={`flex-1 text-white font-bold py-3 rounded-lg transition-colors ${!canDownload || isProcessing ? 'bg-blue-300 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'}`}
                >
                  {t('editor.downloadBtn')}
                </button>
                <button
                  onClick={triggerUpload}
                  className="flex-1 bg-blue-600 text-white font-bold py-3 rounded-lg hover:bg-blue-700 transition-colors"
                >
                  {t('editor.uploadBtn')}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  className="hidden"
                  onChange={onFileSelected}
                />
              </div>
              {currentLocale === 'en' && hasDownloaded ? (
                <aside
                  data-testid="editor-post-download-cta"
                  className="mt-3 flex flex-col items-start justify-between gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3.5 py-3 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-gray-900">
                      Want to animate your pixel sprite?
                    </p>
                    <p className="mt-0.5 text-xs text-gray-700">
                      Turn 1 static character into a 16-frame walk, idle, jump, or attack sheet with SpriteVillage AI (1 free animation on sign-in).
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <a
                      href={postDownloadSpriteUrl}
                      target="_blank"
                      rel="noopener"
                      className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 whitespace-nowrap"
                    >
                      Animate with AI &rarr;
                    </a>
                    <Link
                      to="/converter/gif-to-sprite-sheet/"
                      className="text-xs font-medium text-emerald-800 underline underline-offset-2 hover:text-emerald-950 whitespace-nowrap"
                    >
                      GIF to Sprite Sheet (Free)
                    </Link>
                  </div>
                </aside>
              ) : null}
            </div>

            {/* 控制区域 */}
            <div data-testid="editor-controls" className={`space-y-4 ${panelHeight} ${mobileFlow ? 'overflow-visible lg:overflow-auto' : 'overflow-auto'}`}>
              {/* Section header + download CTA */}
              {/* Page-scrolling controls clear the site's h-20 header and its border. */}
              <div className={`sticky ${mobileFlow ? 'top-[calc(5rem+1px)] lg:top-0' : 'top-0'} z-10 bg-white/90 backdrop-blur pb-2`}>
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center border rounded px-2 py-1 text-sm bg-white">{t('editor.section.general')}</span>
                  <button
                    onClick={downloadImage}
                    disabled={!canDownload || isProcessing}
                    className={`ml-auto inline-flex items-center justify-center rounded-lg px-3 py-2 text-sm font-semibold text-white transition-colors ${!canDownload || isProcessing ? 'bg-blue-300 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'}`}
                  >
                    {t('editor.downloadBtn')}
                  </button>
                </div>
                <div className="mt-2 h-[2px] w-full bg-gray-900/80" />
              </div>
              <Adjustments state={state} dispatch={dispatch} customPalettes={customPalettes} onZoomChange={handleZoomChange} fixedOutput={fixedOutput} />
              <ExportPanel
                exportFormat={state.exportFormat}
                setExportFormat={(value)=>dispatch({type:'SET', field:'exportFormat', value})}
                exportSize={state.exportSize}
                setExportSize={(value)=>dispatch({type:'SET', field:'exportSize', value})}
                transparentBG={state.transparentBG}
                setTransparentBG={(v)=>dispatch({type:'SET', field:'transparentBG', value:v})}
                quality={state.quality}
                setQuality={(value)=>dispatch({type:'SET', field:'quality', value})}
                fixedOutput={fixedOutput}
              />
              <PaletteManager 
                onSavePalette={upsertPalette} 
                onDeletePalette={deletePalette}
                onRenamePalette={handleRenamePalette}
                onClearAllPalettes={handleClearAllPalettes}
                onExportPaletteLibrary={handleExportPaletteLibrary}
                onImportPaletteLibrary={importPaletteLibrary}
                customPalettes={customPalettes}
                activePaletteName={state.palette}
                onApplyPalette={(paletteName) => dispatch({type:'SET', field:'palette', value:paletteName})}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default Editor;
