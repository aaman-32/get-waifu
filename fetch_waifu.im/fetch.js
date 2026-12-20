import fs from 'node:fs/promises';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Fetches unique images from the API until all records are collected or no new items appear.
 * @param {string} outputFile - Path to the output JSON file.
 * @param {object} options - Configuration for pageSize, delayMs, isNsfw, and maxDryStreak.
 */
export async function fetchAllImagesToJson(outputFile = 'images.json', options = {}) {
  const {
    pageSize = 50,
    delayMs = 1000, // 1 second between requests
    isNsfw = 'All', // 'False', 'True', or 'All'
    maxDryStreak = 35, // Stop after 25 consecutive requests with 0 new unique items
  } = options;

  const baseUrl = 'https://waifu-api-031n.onrender.com/images';
  const uniqueItems = new Map();
  let requestCount = 0;
  let dryStreak = 0;
  let totalCount = Infinity;

  while (uniqueItems.size < totalCount && dryStreak < maxDryStreak) {
    requestCount++;
    // Note: If the API supports an ordering parameter in its API Reference (e.g., OrderBy=Id),
    // adding it here will make standard pagination deterministic and much faster.
    const url = `${baseUrl}?PageSize=${pageSize}&IsNsfw=${isNsfw}`;
    console.log(`Request #${requestCount}...`);

    const response = await fetch(url);

    // Handle rate-limiting (HTTP 429) with backoff
    if (response.status === 429) {
      const retryAfter = response.headers.get('Retry-After');
      const waitTime = retryAfter ? Number(retryAfter) * 1000 : 5000;
      console.warn(`Rate limited (429). Waiting ${waitTime}ms before retrying...`);
      requestCount--;
      await sleep(waitTime);
      continue;
    }

    if (!response.ok) {
      throw new Error(`API request failed on request #${requestCount}: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();

    if (typeof data.totalCount === 'number' && data.totalCount > 0) {
      totalCount = data.totalCount;
    }

    let newItemsAdded = 0;
    if (Array.isArray(data.items)) {
      for (const item of data.items) {
        if (!uniqueItems.has(item.id)) {
          uniqueItems.set(item.id, item);
          newItemsAdded++;
        }
      }
    }

    if (newItemsAdded === 0) {
      dryStreak++;
    } else {
      dryStreak = 0;
    }

    console.log(
      `+${newItemsAdded} new | Total unique: ${uniqueItems.size} / ${Number.isFinite(totalCount) ? totalCount : '?'} (Dry streak: ${dryStreak}/${maxDryStreak})`
    );

    if (uniqueItems.size < totalCount && dryStreak < maxDryStreak) {
      await sleep(delayMs);
    }
  }

  const allItems = Array.from(uniqueItems.values());
  await fs.writeFile(outputFile, JSON.stringify(allItems, null, 2), 'utf-8');
  console.log(`Saved ${allItems.length} unique image records to ${outputFile}`);
}