const express = require('express');
const router = express.Router();
const { genAI } = require('../services/ai');
const { getPromptForLanguage, detectLanguage } = require('../prompts/flowchart');
const config = require('../config');

router.post('/', async (req, res) => {
    try {
        const { code, language } = req.body;

        if (!code) {
            return res.status(400).json({ error: "No code provided" });
        }

        const detectedLanguage = language || detectLanguage(code);
        const systemPrompt = getPromptForLanguage(detectedLanguage);

        console.log(`Analyzing ${detectedLanguage} code...`);

        const model = genAI.getGenerativeModel({
            model: config.geminiModel,
            generationConfig: { responseMimeType: "application/json" }
        });

        const result = await model.generateContent([
            systemPrompt,
            `Analyze this code and create a flowchart:\n${code}`
        ]);

        const responseText = result.response.text();
        const data = JSON.parse(responseText);

        console.log("Flowchart generated successfully!");
        res.json({
            ...data,
            language: detectedLanguage
        });
    } catch (error) {
        console.error("Server Error:", error);
        res.status(500).json({
            error: "Failed to generate flowchart",
            details: error.message
        });
    }
});

module.exports = router;
