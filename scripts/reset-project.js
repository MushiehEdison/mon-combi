#!/usr/bin/env node

/**
 * This script preserves the starter files in /example and creates a blank /src/app directory.
 * It never deletes files; it cancels if a destination would overwrite existing content.
 * You can remove the `reset-project` script from package.json and safely delete this file after running it.
 */

const fs = require("fs");
const path = require("path");
const readline = require("readline");

const root = process.cwd();
const oldDirs = ["src"];
const exampleDir = "example";
const newAppDir = "src/app";
const exampleDirPath = path.join(root, exampleDir);
// Demo images and folders used only by the files in /src
const exampleAssets = [
  "expo-badge.png",
  "expo-badge-white.png",
  "expo-logo.png",
  "logo-glow.png",
  "react-logo.png",
  "react-logo@2x.png",
  "react-logo@3x.png",
  "tutorial-web.png",
  "tabIcons",
];

const indexContent = `import { Text, View, StyleSheet } from "react-native";

export default function Index() {
  return (
    <View style={styles.container}>
      <Text>Edit src/app/index.tsx to edit this screen.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
`;

const layoutContent = `import { Stack } from "expo-router";

export default function RootLayout() {
  return <Stack />;
}
`;

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

const moveDirectories = async (userInput) => {
  try {
    if (userInput !== "y") {
      console.log("Annulé ; aucun fichier n’a été modifié.");
      return;
    }

    const sources = [...oldDirs, ...exampleAssets.map((asset) => path.join("assets/images", asset))];
    for (const source of sources) {
      const sourcePath = path.join(root, source);
      if (!fs.existsSync(sourcePath)) continue;
      const destinationPath = path.join(exampleDirPath, source);
      if (fs.existsSync(destinationPath)) {
        throw new Error(`La destination existe déjà : ${path.relative(root, destinationPath)}. Aucun fichier n’a été déplacé.`);
      }
    }

    await fs.promises.mkdir(exampleDirPath, { recursive: true });
    await fs.promises.mkdir(path.join(exampleDirPath, "assets/images"), { recursive: true });
    console.log(`📁 /${exampleDir} directory ready.`);

    for (const dir of oldDirs) {
      const oldDirPath = path.join(root, dir);
      if (fs.existsSync(oldDirPath)) {
        const newDirPath = path.join(root, exampleDir, dir);
        await fs.promises.rename(oldDirPath, newDirPath);
        console.log(`➡️ /${dir} moved to /${exampleDir}/${dir}.`);
      } else {
        console.log(`➡️ /${dir} does not exist, skipping.`);
      }
    }

    // Move demo assets to /example without removing the originals.
    for (const asset of exampleAssets) {
      const assetPath = path.join(root, "assets/images", asset);
      if (fs.existsSync(assetPath)) {
        const newAssetPath = path.join(exampleDirPath, "assets/images", asset);
        await fs.promises.rename(assetPath, newAssetPath);
        console.log(`➡️ /assets/images/${asset} moved to /${exampleDir}/assets/images/${asset}.`);
      }
    }

    // Create new /src/app directory
    const newAppDirPath = path.join(root, newAppDir);
    await fs.promises.mkdir(newAppDirPath, { recursive: true });
    console.log("\n📁 New /src/app directory created.");

    // Create index.tsx
    const indexPath = path.join(newAppDirPath, "index.tsx");
    await fs.promises.writeFile(indexPath, indexContent, { flag: "wx" });
    console.log("📄 src/app/index.tsx created.");

    // Create _layout.tsx
    const layoutPath = path.join(newAppDirPath, "_layout.tsx");
    await fs.promises.writeFile(layoutPath, layoutContent, { flag: "wx" });
    console.log("📄 src/app/_layout.tsx created.");

    console.log("\n✅ Project reset complete. Next steps:");
    console.log(
      `1. Run \`npx expo start\` to start a development server.\n2. Edit src/app/index.tsx to edit the main screen.\n3. Put all your application code in /src, only screens and layout files should be in /src/app.\n4. The starter files were preserved in /${exampleDir}.`
    );
  } catch (error) {
    console.error(`❌ Error during script execution: ${error.message}`);
    process.exitCode = 1;
  }
};

rl.question(
  "Move starter files to /example? This never deletes files. (Y/n): ",
  (answer) => {
    const userInput = answer.trim().toLowerCase() || "y";
    if (userInput === "y" || userInput === "n") {
      moveDirectories(userInput).finally(() => rl.close());
    } else {
      console.log("❌ Invalid input. Please enter 'Y' or 'N'.");
      rl.close();
    }
  }
);
