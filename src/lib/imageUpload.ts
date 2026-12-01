export interface ImageCompressionOptions {
  maxDimension?: number;
  maxDataUrlLength?: number;
}

export async function compressImageFileToDataUrl(
  file: File,
  options: ImageCompressionOptions = {}
): Promise<string> {
  const maxDimension = options.maxDimension ?? 512;
  const maxDataUrlLength = options.maxDataUrlLength ?? 220_000;

  if (!file.type || !file.type.startsWith("image/")) {
    throw new Error("Please choose a valid image file (PNG, JPG, or WEBP).");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("Image file is too large (maximum 10 MB before compression).");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode the selected image."));
      el.src = objectUrl;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) {
      throw new Error("Selected image has invalid dimensions.");
    }

    const scale = Math.min(1, maxDimension / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas image processing is unavailable in this browser.");
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Keep transparency for PNG if small enough; otherwise use WEBP/JPEG
    if (file.type === "image/png") {
      const pngUrl = canvas.toDataURL("image/png");
      if (pngUrl.length <= maxDataUrlLength) {
        return pngUrl;
      }
    }

    const formats = ["image/webp", "image/jpeg"];
    const qualities = [0.86, 0.72, 0.56, 0.42];
    for (const mime of formats) {
      for (const quality of qualities) {
        const encoded = canvas.toDataURL(mime, quality);
        if (encoded.length <= maxDataUrlLength) {
          return encoded;
        }
      }
    }

    // Final smaller dimension fallback
    const smallerCanvas = document.createElement("canvas");
    smallerCanvas.width = Math.max(1, Math.round(targetW * 0.65));
    smallerCanvas.height = Math.max(1, Math.round(targetH * 0.65));
    const sCtx = smallerCanvas.getContext("2d");
    if (sCtx) {
      sCtx.drawImage(canvas, 0, 0, smallerCanvas.width, smallerCanvas.height);
      const compact = smallerCanvas.toDataURL("image/jpeg", 0.65);
      if (compact.length <= maxDataUrlLength) {
        return compact;
      }
    }

    throw new Error("Compressed image is still too large to store cleanly. Please choose a smaller image.");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
