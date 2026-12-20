import { downloadImagesFromJson } from "./download.js";
import { fetchAllImagesToJson } from "./fetch.js";

async function main(type) {
  if (type === 'fetch') await fetchAllImagesToJson('images.json', {
    pageSize: 500,
    delayMs: 1000,
    isNsfw: 'All', // Change to 'All' to include NSFW images
  });

  else if (type === 'download') await downloadImagesFromJson('images.json', 'images', {
    delayMs: 500,
  });
}

main('download').catch(console.error);