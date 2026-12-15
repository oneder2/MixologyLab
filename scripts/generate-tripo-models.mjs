#!/usr/bin/env node
/**
 * Reproducible Tripo3D OpenAPI v2 asset generator using TRIPO_API_KEY from .env.local.
 * Uploads references/backbar_wall_ref.png and references/bar_counter_ref.png
 * and downloads public/models/backbar_wall.glb and public/models/bar_counter.glb.
 */
import fs from 'node:fs';
import path from 'node:path';

function loadApiKey() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) throw new Error('.env.local not found');
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    if (line.trim().startsWith('TRIPO_API_KEY=')) {
      return line.trim().split('=', 2)[1].replace(/^['"]|['"]$/g, '');
    }
  }
  throw new Error('TRIPO_API_KEY not found in .env.local');
}

async function uploadImage(apiKey, filePath) {
  const bytes = fs.readFileSync(filePath);
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: 'image/png' }), path.basename(filePath));
  const res = await fetch('https://api.tripo3d.ai/v2/openapi/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form
  });
  const json = await res.json();
  if (json.code !== 0) throw new Error(`Upload failed (${json.code}): ${json.message}`);
  return json.data.image_token;
}

async function generateGlb(apiKey, imagePath, outputGlbPath) {
  console.log(`Uploading ${imagePath}...`);
  const token = await uploadImage(apiKey, imagePath);
  const taskRes = await fetch('https://api.tripo3d.ai/v2/openapi/task', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      type: 'image_to_model',
      file: { type: 'png', file_token: token },
      face_limit: 25000,
      texture: true,
      pbr: true
    })
  });
  const taskJson = await taskRes.json();
  if (taskJson.code !== 0) {
    throw new Error(`Tripo task creation failed (${taskJson.code}): ${taskJson.message} (${taskJson.suggestion ?? ''})`);
  }
  const taskId = taskJson.data.task_id;
  console.log(`Task ${taskId} submitted. Polling...`);

  for (let i = 0; i < 90; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const pollRes = await fetch(`https://api.tripo3d.ai/v2/openapi/task/${taskId}`, {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    const pollJson = await pollRes.json();
    const status = pollJson.data?.status;
    if (status === 'success') {
      const modelUrl = pollJson.data?.output?.pbr_model || pollJson.data?.output?.model;
      if (!modelUrl) throw new Error('No GLB URL in task output');
      const glbRes = await fetch(modelUrl);
      const buf = Buffer.from(await glbRes.arrayBuffer());
      fs.mkdirSync(path.dirname(outputGlbPath), { recursive: true });
      fs.writeFileSync(outputGlbPath, buf);
      console.log(`Saved ${outputGlbPath} (${buf.length} bytes)`);
      return;
    }
    if (status === 'failed' || status === 'cancelled' || status === 'expired') {
      throw new Error(`Task ${taskId} ended with status: ${status}`);
    }
  }
  throw new Error(`Task ${taskId} timed out`);
}

async function main() {
  const apiKey = loadApiKey();
  await generateGlb(apiKey, 'references/backbar_wall_ref.png', 'public/models/backbar_wall.glb');
  await generateGlb(apiKey, 'references/bar_counter_ref.png', 'public/models/bar_counter.glb');
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
