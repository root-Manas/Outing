const Jimp = require('jimp');
const fs = require('fs');
const path = require('path');

const srcPath = path.join(__dirname, 'screen.png');
const resDir = path.join(__dirname, 'android', 'app', 'src', 'main', 'res');

const sizes = {
  'mipmap-mdpi': 48,
  'mipmap-hdpi': 72,
  'mipmap-xhdpi': 96,
  'mipmap-xxhdpi': 144,
  'mipmap-xxxhdpi': 192,
};

async function processIcon() {
  try {
    const image = await Jimp.read(srcPath);
    
    // Autocrop removes all surrounding borders of the same color as the top-left pixel
    image.autocrop();
    
    // Add a tiny bit of padding (e.g. 15%) so it doesn't touch the absolute frame edge
    const pad = Math.floor(Math.max(image.bitmap.width, image.bitmap.height) * 0.15);
    const newWidth = image.bitmap.width + pad * 2;
    const newHeight = image.bitmap.height + pad * 2;
    
    const paddedImage = new Jimp(newWidth, newHeight, '#ffffff');
    paddedImage.composite(image, pad, pad);
    
    // Make sure the image is perfectly square for the Android icon
    const size = Math.max(newWidth, newHeight);
    const squareImage = new Jimp(size, size, '#ffffff');
    squareImage.composite(paddedImage, (size - newWidth) / 2, (size - newHeight) / 2);

    for (const [folder, targetSize] of Object.entries(sizes)) {
      const folderPath = path.join(resDir, folder);
      if (!fs.existsSync(folderPath)) fs.mkdirSync(folderPath, { recursive: true });
      
      const resized = squareImage.clone().resize(targetSize, targetSize, Jimp.RESIZE_BICUBIC);
      
      await resized.writeAsync(path.join(folderPath, 'ic_launcher.png'));
      await resized.writeAsync(path.join(folderPath, 'ic_launcher_round.png'));
      console.log(`Generated ${targetSize}x${targetSize} in ${folder}`);
    }
    
    console.log("All cropped icons generated successfully!");
  } catch (err) {
    console.error("Error generating icons:", err);
  }
}

processIcon();
