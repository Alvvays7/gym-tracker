import { readBarcode } from './barcode.js';
import { readCode } from './plugin/lib/barcode-number.js';
import { findProduct } from './plugin/lib/product-lookup.js';
import { nutritionLabelPrompt, readNutritionLabel } from './photo-handoff.js';

const byId = (id) => document.getElementById(id);
const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

async function builtInReader() {
  try {
    const supported = await globalThis.BarcodeDetector?.getSupportedFormats() ?? [];
    const usable = formats.filter((format) => supported.includes(format));
    return usable.length ? new globalThis.BarcodeDetector({ formats: usable }) : null;
  } catch {
    return null;
  }
}

// `onProduct(product)` receives the food. `onManual()` starts a blank meal instead.
export function createScanner({ onProduct, onManual, readLabel }) {
  const dialog = byId('barcode-dialog');
  const video = byId('barcode-video');
  const form = byId('barcode-form');
  const status = byId('barcode-status');
  const labelPanel = byId('barcode-label');
  const labelHandoff = byId('label-handoff');
  const labelPhoto = byId('label-photo');
  const labelPrompt = byId('label-prompt');
  const labelReply = byId('label-reply');
  labelPrompt.value = nutritionLabelPrompt;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const reader = builtInReader();
  // Goes up each time the dialog opens or closes, so late answers from an earlier visit are ignored.
  let visit = 0;
  let stream = null;
  let looking = false;
  let tried = null;

  async function read(source, width, height, largest) {
    const scale = Math.min(1, largest / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const own = readBarcode(context.getImageData(0, 0, canvas.width, canvas.height));
    if (own) return own;
    try {
      const [found] = await (await reader)?.detect(canvas) ?? [];
      return found ? readCode(found.rawValue) : null;
    } catch {
      return null;
    }
  }

  function stopCamera() {
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
    byId('barcode-camera').hidden = true;
  }

  function resetLabel() {
    labelPanel.hidden = true;
    labelHandoff.hidden = true;
    labelPhoto.value = '';
    labelReply.value = '';
  }

  function review(product) {
    dialog.close();
    onProduct(product);
  }

  async function lookUp(code) {
    if (looking) return;
    const current = visit;
    looking = true;
    tried = code;
    form.elements.code.value = code;
    byId('barcode-manual').hidden = true;
    resetLabel();
    status.textContent = 'Looking up ' + code + '…';
    try {
      const product = await findProduct(code);
      if (current !== visit) return;
      if (product) {
        review(product);
        return;
      }
      stopCamera();
      status.textContent = 'That product isn’t in Open Food Facts yet. Photograph the nutrition label or enter the numbers yourself.';
      labelPanel.hidden = false;
      byId('barcode-manual').hidden = false;
    } catch (error) {
      if (current === visit) status.textContent = error.message;
    } finally {
      if (current === visit) looking = false;
    }
  }

  async function watch(current) {
    while (current === visit && stream) {
      if (!looking && video.videoWidth) {
        const code = await read(video, video.videoWidth, video.videoHeight, 1280);
        // Stay quiet about a pack that was just looked up and is still in view.
        if (current === visit && code && code !== tried) await lookUp(code);
      }
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
  }

  async function startCamera(current) {
    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = 'This browser can’t open a camera here. Type the number or choose a photo.';
      return;
    }
    status.textContent = 'Starting the camera…';
    try {
      const opened = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (current !== visit || !labelPanel.hidden) {
        opened.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = opened;
      video.srcObject = stream;
      byId('barcode-camera').hidden = false;
      await video.play();
      if (!looking && current === visit && labelPanel.hidden) status.textContent = 'Hold the barcode flat, about a hand’s width away.';
      watch(current);
    } catch (error) {
      if (current !== visit || !labelPanel.hidden) return;
      stopCamera();
      status.textContent = (error.name === 'NotAllowedError' ? 'The camera is blocked for this site.' : 'No camera is available.')
        + ' Type the number or choose a photo.';
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const code = readCode(form.elements.code.value);
    if (code) lookUp(code);
    else {
      status.textContent = 'That number doesn’t check out. Type all the digits under the bars, including the small ones at the ends.';
      form.elements.code.focus();
    }
  });
  byId('barcode-photo').addEventListener('change', async (event) => {
    const input = event.currentTarget;
    const [photo] = input.files;
    if (!photo || looking) return;
    const current = visit;
    status.textContent = 'Reading the photo…';
    let code = null;
    try {
      const bitmap = await createImageBitmap(photo);
      // A close-up reads best small, and a pack further away needs the detail.
      for (const largest of [1600, 800, 3200]) code ??= await read(bitmap, bitmap.width, bitmap.height, largest);
      bitmap.close();
    } catch {
      // Unreadable files get the same advice as unreadable barcodes.
    }
    input.value = '';
    if (current !== visit) return;
    if (code) lookUp(code);
    else status.textContent = 'I couldn’t read a barcode in that photo. Try a closer, sharper one, or type the number.';
  });
  labelPhoto.addEventListener('change', async () => {
    const [photo] = labelPhoto.files;
    labelPhoto.value = '';
    if (!photo || looking || labelPanel.hidden) return;
    const current = visit;
    looking = true;
    labelHandoff.hidden = true;
    status.textContent = 'Reading the nutrition label…';
    try {
      const product = await readLabel(photo);
      if (current !== visit || !dialog.open) return;
      if (product) {
        review(product);
        return;
      }
      status.textContent = 'Use your own chat to read this label.';
      labelHandoff.hidden = false;
    } catch {
      if (current !== visit || !dialog.open) return;
      status.textContent = 'Couldn’t read the label automatically. Try a clearer photo or use your own chat.';
      labelHandoff.hidden = false;
    } finally {
      if (current === visit) looking = false;
    }
  });

  byId('copy-label-prompt').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(nutritionLabelPrompt);
    } catch {
      labelPrompt.focus();
      labelPrompt.select();
    }
  });
  byId('review-label').addEventListener('click', () => {
    if (looking || labelHandoff.hidden) return;
    try {
      review(readNutritionLabel(labelReply.value));
    } catch (error) {
      status.textContent = error.message;
    }
  });
  byId('barcode-manual').addEventListener('click', () => {
    dialog.close();
    onManual();
  });
  dialog.addEventListener('close', () => {
    visit += 1;
    looking = false;
    stopCamera();
  });

  return {
    open() {
      visit += 1;
      looking = false;
      tried = null;
      form.reset();
      resetLabel();
      byId('barcode-manual').hidden = true;
      status.textContent = '';
      dialog.showModal();
      startCamera(visit);
    },
  };
}
