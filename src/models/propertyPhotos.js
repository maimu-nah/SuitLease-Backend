const sharp = require("sharp");
const { check } = require("../http");

// Decode and re-encode uploads. Never serve user-supplied file bytes or metadata.
module.exports = async function photos(images) {
  if (!images) return;
  const result = [];
  for (const data of images) {
    let photo;
    try {
      const source = sharp(Buffer.from(data.split(",")[1], "base64"), {
        limitInputPixels: 25000000,
      });
      const { format } = await source.metadata();
      if (!["jpeg", "png", "webp"].includes(format)) throw Error();
      photo = await source
        .rotate()
        .resize(1440, 1080, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
    } catch {
      check(
        false,
        400,
        "Use a valid JPG, PNG or WebP photo under 25 megapixels.",
      );
    }
    check(photo.length <= 750000, 400, "Please use a smaller photo.");
    result.push("data:image/webp;base64," + photo.toString("base64"));
  }
  return result;
};
