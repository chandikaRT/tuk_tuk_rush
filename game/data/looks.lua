-- Colours a tuk can have (the first eight are also the rivals'), and the rivals' ready-made stickers.
-- The sticker pictures come from tools/export/garage.js: keep the same order there. Players type their own words instead.
local M = {
	paints = { "b3122e", "1f6fb5", "178a4c", "e1a91a", "6b2d8f", "e0567a", "2a9d8f", "c9ccd1", "e8702a", "2b2d36", "f3eee2", "8fbf3a" },
	stickers = { "අම්මා", "තාත්තා", "බුදු සරණයි", "දෙවි පිහිටයි", "යමු යමු!", "මචං පොඩ්ඩක් ඉන්න", "அம்மா", "NO TENSION", "KING OF PETTAH", "HORN OK PLEASE", "SLOW? NEVER" },
}
-- The ready-made sticker with these words, or 0
function M.number(words)
	for i, w in ipairs(M.stickers) do if w == words then return i end end
	return 0
end
return M
