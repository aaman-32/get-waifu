import fs from 'node:fs/promises';
import path from 'node:path';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Reads the metadata JSON file and downloads all images to a folder with concurrency and rate limiting.
 * @param {string} jsonFile - Path to the saved JSON metadata file.
 * @param {string} outputDir - Folder where images will be saved.
 * @param {object} options - Configuration for concurrency, delayMs, and maxRetries.
 */
export async function downloadImagesFromJson(jsonFile = 'images.json', outputDir = 'images', options = {}) {
  const {
    concurrency = 3, // Number of concurrent downloads
    delayMs = 200,   // Delay between starting each request
    maxRetries = 3,
  } = options;

  await fs.mkdir(outputDir, { recursive: true });

  const rawData = await fs.readFile(jsonFile, 'utf-8');
  const items = JSON.parse(rawData);

  console.log(`Found ${items.length} images to download into "${outputDir}/" (Concurrency: ${concurrency})...`);

  let currentIndex = 0;
  let completedCount = 0;

  // Define a worker function that processes items from the array
  const worker = async () => {
    while (currentIndex < items.length) {
      const index = currentIndex++;
      const item = items[index];

      if (!item || !item.url) continue;

      // Use the API's id + extension (e.g., "6758.png"), falling back to URL basename
      const ext = item.extension || path.extname(new URL(item.url).pathname) || '.jpg';
      const fileName = item.id ? `${item.id}${ext}` : path.basename(new URL(item.url).pathname);
      const filePath = path.join(outputDir, fileName);

      // Skip if already downloaded
      try {
        await fs.access(filePath);
        console.log(`[${index + 1}/${items.length}] Skipping existing: ${fileName}`);
        completedCount++;
        continue;
      } catch {
        // File does not exist; proceed to download
      }

      // Optional pacing delay before initiating the request to respect rate-limits
      if (delayMs > 0) {
        await sleep(delayMs);
      }

      let attempt = 0;
      while (attempt < maxRetries) {
        attempt++;
        try {
          const res = await fetch(item.url);

          if (res.status === 429) {
            const retryAfter = res.headers.get('Retry-After');
            const waitTime = retryAfter ? Number(retryAfter) * 1000 : 5000 * attempt;
            console.warn(`[${index + 1}/${items.length}] Rate limited on ${fileName}. Waiting ${waitTime}ms...`);
            await sleep(waitTime);
            continue;
          }

          if (!res.ok) {
            throw new Error(`HTTP ${res.status} ${res.statusText}`);
          }

          const buffer = Buffer.from(await res.arrayBuffer());
          await fs.writeFile(filePath, buffer);
          console.log(`[${index + 1}/${items.length}] Downloaded: ${fileName}`);
          completedCount++;
          break;
        } catch (err) {
          console.error(`[${index + 1}/${items.length}] Attempt ${attempt} failed for ${fileName}: ${err.message}`);
          if (attempt < maxRetries) {
            await sleep(2000 * attempt);
          }
        }
      }
    }
  };

  // Spawn `concurrency` number of workers running in parallel
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);

  console.log('Download complete.');
}