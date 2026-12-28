const express = require("express");
const crypto = require("crypto");

const pool = require("../db/pool");
const supabase = require("../supabase/client");
const { requireAdmin } = require("../middleware/admin");

const router = express.Router();
router.use(requireAdmin);

const TYPES = {
  video: { "video/mp4": "mp4", "video/webm": "webm" },
  cover: { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" },
};

// The browser uploads straight to Supabase, so large files never pass through Render.
router.post("/upload-url", async (req, res, next) => {
  try {
    const { kind, contentType } = req.body;
    const ext = TYPES[kind]?.[contentType];
    if (!ext) {
      return res.status(400).json({ error: "Use an MP4 or WebM video and a JPG, PNG or WebP cover." });
    }

    const name = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}.${ext}`;
    const bucket = kind === "video" ? "ebooks" : "covers"; // "ebooks" is already private
    const path = kind === "video" ? `videos/${name}` : name;

    const { data, error } = await supabase.storage.from(bucket).createSignedUploadUrl(path);
    if (error) throw new Error(error.message);

    res.json({
      upload_url: data.signedUrl,
      key: kind === "video" ? path : `covers/${name}`,
    });
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const title = String(req.body.title || "").trim();
    const description = String(req.body.description || "").trim();
    const priceKobo = Number(req.body.price_kobo);
    const fileKey = String(req.body.file_key || "");
    const coverKey = req.body.cover_key ? String(req.body.cover_key) : null;

    if (!title || !description || !Number.isSafeInteger(priceKobo) || priceKobo <= 0) {
      return res.status(400).json({ error: "Title, description and price are required." });
    }
    if (!/^videos\/[\w-]+\.(mp4|webm)$/.test(fileKey)) {
      return res.status(400).json({ error: "Invalid video file." });
    }

    const { data, error } = await supabase.storage
      .from("ebooks")
      .list("videos", { search: fileKey.slice(7) });
    if (error || !data?.some((f) => f.name === fileKey.slice(7))) {
      return res.status(400).json({ error: "The video did not finish uploading." });
    }

    const slug =
      title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") +
      "-" + crypto.randomBytes(4).toString("hex");

    const result = await pool.query(
      `INSERT INTO books
        (title, slug, description, category, price_kobo, file_key, cover_key, is_published, media_type)
       VALUES ($1, $2, $3, 'Videos', $4, $5, $6, TRUE, 'video')
       RETURNING id, title`,
      [title, slug, description, priceKobo, fileKey, coverKey]
    );

    res.status(201).json({ video: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
