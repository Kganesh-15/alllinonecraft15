// routes/create-project.js
// "Create complete project with AI": one idea -> story, characters, scenes, poster images,
// video prompts, music prompt, voiceover script and social captions, saved as one project.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MAX_PROJECT_BYTES = 2 * 1024 * 1024;
const JOB_TTL = 3 * 60 * 60 * 1000;
const jobs = new Map();

module.exports = function mountCompleteProject(app, deps) {
  const { readDb, writeDb, requireAuth, aiQuota, chatCompletion, makeImage, parseJsonLoose, dir, publicBase } = deps;
  const ASSET_DIR = path.join(dir, 'assets');
  if (!fs.existsSync(ASSET_DIR)) fs.mkdirSync(ASSET_DIR, { recursive: true });

  // Generated image -> file on disk. Returns { url, record } or null.
  const saveImageFile = (userId, imageUrl) => {
    const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(imageUrl || '');
    if (!m) return imageUrl ? { url: imageUrl, record: null } : null; // remote URL: keep as-is
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length < 100) return null;
    const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
    const id = crypto.randomUUID();
    const file = `${id}.${ext}`;
    fs.writeFileSync(path.join(ASSET_DIR, file), buf);
    return {
      url: `${publicBase}/assets/${file}`,
      record: { id, userId, name: `poster-${id.slice(0, 6)}.${ext}`, mime: `image/${m[1]}`, file, size: buf.length, createdAt: Date.now() }
    };
  };

  const planPrompt = (idea, style) =>
    `Plan a complete short media project from this idea: "${idea}". Visual style: ${style}.\n` +
    `Return ONLY valid JSON, no markdown, in this shape:\n` +
    `{"title":"","logline":"one sentence",` +
    `"characters":[{"name":"","role":"","look":"visual description"}],` +
    `"scenes":[{"title":"","summary":"2 sentences"}],` +
    `"posterPrompts":["","",""],"videoPrompts":["","",""],` +
    `"musicPrompt":"mood, tempo, instruments","voiceoverScript":"60-90 words",` +
    `"socialPosts":{"instagram":"","youtube":"","x":""}}\n` +
    `Rules: 3-6 scenes; 2-4 characters; each posterPrompt describes one striking image with no text in it; ` +
    `each videoPrompt is a 5-second shot; keep characters and setting consistent everywhere. ` +
    `Original characters only: no real people and no copyrighted characters.`;

  const runJob = async (job) => {
    try {
      job.message = 'Planning story, characters and scenes...';
      const { text } = await chatCompletion(
        [{ role: 'system', content: 'You are a creative director. Output only JSON.' },
         { role: 'user', content: planPrompt(job.idea, job.style) }],
        { maxTokens: 2500, returnMeta: true }
      );
      const plan = parseJsonLoose(text);
      job.plan = plan;

      const posters = [];
      const records = [];
      const prompts = (Array.isArray(plan.posterPrompts) ? plan.posterPrompts : []).slice(0, 3);
      for (let i = 0; i < prompts.length; i++) {
        job.message = `Drawing poster ${i + 1} of ${prompts.length}...`;
        try {
          const { imageUrl } = await makeImage(String(prompts[i]).slice(0, 800), job.imageStyle);
          const saved = saveImageFile(job.userId, imageUrl);
          if (saved) {
            posters.push(saved.url);
            if (saved.record) records.push(saved.record);
          }
        } catch (err) {
          console.warn('[complete] poster failed:', err.message);
        }
      }

      job.message = 'Saving your project...';
      const data = {
        idea: job.idea,
        plan,
        posters,
        videoPrompts: Array.isArray(plan.videoPrompts) ? plan.videoPrompts : [],
        musicPrompt: plan.musicPrompt || '',
        voiceoverScript: plan.voiceoverScript || '',
        socialPosts: plan.socialPosts || {},
        createdWith: 'ai-complete-project'
      };
      const bytes = Buffer.byteLength(JSON.stringify(data), 'utf8');
      if (bytes > MAX_PROJECT_BYTES) throw new Error('generated project is too large');

      // Re-read before writing: the AI calls took minutes, other requests may have saved meanwhile
      const db = readDb();
      db.projects = db.projects || [];
      db.assets = db.assets || [];
      const now = Date.now();
      const project = {
        id: crypto.randomUUID(), userId: job.userId,
        title: String(plan.title || job.idea).slice(0, 120), type: 'story',
        data, bytes, version: 1, createdAt: now, updatedAt: now,
        trashedAt: null, shareId: null, versions: []
      };
      db.projects.push(project);
      db.assets.push(...records);
      writeDb(db);

      job.projectId = project.id;
      job.status = 'done';
      job.message = 'Done';
    } catch (err) {
      console.error('[complete] failed:', err.message);
      job.status = 'error';
      job.message = 'AI engines are busy or out of free quota. Please try again in a minute.';
    }
  };

  app.post('/api/ai/create-project', requireAuth, aiQuota, (req, res) => {
    const idea = String(req.body?.idea || '').trim().slice(0, 600);
    if (idea.length < 5) return res.status(400).json({ success: false, message: 'Describe your idea in at least a sentence.' });
    const running = [...jobs.values()].filter(j => j.status === 'running').length;
    if (running >= 2) return res.status(429).json({ success: false, message: 'Two projects are being created right now. Please wait a moment.' });

    const job = {
      id: crypto.randomUUID(), userId: req.user.id, status: 'running', message: 'Starting...',
      idea,
      style: String(req.body?.style || 'cinematic').slice(0, 40),
      imageStyle: ['2d', '3d'].includes(req.body?.imageStyle) ? req.body.imageStyle : null,
      plan: null, projectId: null, createdAt: Date.now()
    };
    jobs.set(job.id, job);
    runJob(job); // background
    res.status(202).json({ success: true, jobId: job.id });
  });

  app.get('/api/ai/create-project/:id', requireAuth, (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job || job.userId !== req.user.id) return res.status(404).json({ success: false, message: 'Job not found.' });
    res.json({
      success: true,
      status: job.status,
      message: job.message,
      projectId: job.projectId,
      plan: job.status === 'done' ? job.plan : null
    });
  });

  setInterval(() => {
    for (const [id, job] of jobs) if (Date.now() - job.createdAt > JOB_TTL) jobs.delete(id);
  }, 15 * 60 * 1000);
};