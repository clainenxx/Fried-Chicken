// Kompres & resize gambar di BROWSER sebelum diupload ke R2 (dipanggil dari
// AdminProduk.jsx & AdminBanner.jsx, sebelum uploadImageIfNeeded). Kenapa di
// sini, bukan di Edge Function/R2: admin biasanya upload foto langsung dari
// HP (bisa 3-8 MB, resolusi tinggi apa adanya dari kamera) padahal yang
// tampil di halaman publik (ProductCard, Home.jsx, banner carousel) paling
// besar cuma beberapa ratus pixel lebar -- kalau file asli yang diupload,
// customer harus download gambar berukuran jauh lebih besar dari yang
// dibutuhkan, bikin halaman publik lambat/berat terutama di koneksi seluler.
// Kompres di client juga lebih murah daripada proses ulang di server
// (tidak perlu Edge Function tambahan/library image-processing).
//
// Caranya: resize ke lebar/tinggi maksimum via <canvas>, lalu re-encode
// sebagai WEBP kualitas 0.8 (ALLOWED_CONTENT_TYPES di
// supabase/functions/product-image-upload/index.ts sudah mengizinkan
// image/webp, jadi tidak perlu ubah apapun di backend).
//
// GIF sengaja DILEWATI (tidak dikompres, upload apa adanya) -- canvas cuma
// menangkap SATU frame, jadi GIF animasi akan rusak jadi gambar diam kalau
// ikut diproses di sini.
const DEFAULT_MAX_DIMENSION = 1280
const DEFAULT_QUALITY = 0.8

/**
 * @param {File} file - file gambar asli dari <input type="file">
 * @param {{ maxDimension?: number, quality?: number }} [options]
 * @returns {Promise<File>} file hasil kompresi, atau file ASLI kalau
 *   kompresi tidak dilakukan/gagal (never throws -- upload tidak boleh
 *   terblokir gara-gara canvas gagal di browser tertentu).
 */
export async function compressImage(file, options = {}) {
  const { maxDimension = DEFAULT_MAX_DIMENSION, quality = DEFAULT_QUALITY } = options

  if (!file || !file.type?.startsWith('image/')) return file
  if (file.type === 'image/gif') return file // animasi -- jangan diproses

  let bitmap
  try {
    bitmap = await loadBitmap(file)

    let { width, height } = bitmap
    if (width > maxDimension || height > maxDimension) {
      if (width >= height) {
        height = Math.round((height / width) * maxDimension)
        width = maxDimension
      } else {
        width = Math.round((width / height) * maxDimension)
        height = maxDimension
      }
    }

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height)

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality))
    if (!blob) return file // browser gagal encode webp -- pakai file asli

    // Kalau hasil kompresi malah lebih besar dari aslinya (jarang -- mis.
    // file kecil yang sudah dikompres sebelumnya), pakai yang asli saja.
    if (blob.size >= file.size) return file

    const newName = file.name.replace(/\.[^./\\]+$/, '') + '.webp'
    return new File([blob], newName, { type: 'image/webp' })
  } catch {
    // Browser lama/gagal decode dst. -- jangan blokir upload, pakai file asli.
    return file
  } finally {
    bitmap?.close?.()
  }
}

function loadBitmap(file) {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file)
  }
  // Fallback untuk browser tanpa createImageBitmap (jarang dipakai lagi).
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = (err) => {
      URL.revokeObjectURL(url)
      reject(err)
    }
    img.src = url
  })
}
