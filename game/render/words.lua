-- Typed words for the back of a tuk. The browser does the typing and the drawing (tukWords in main/page.html), so any
-- language works; here its pictures become textures. On Windows there is no browser: picture() gives nil.
local M = {}
local W, H, LEVELS = 512, 128, 10
local made = {}                                            -- one texture for each tuk, by its number: { path, words }

local function escape(s) return (s:gsub(".", function(c) return string.format("%%%02X", c:byte()) end)) end
local function unescape(s) return (s:gsub("%%(%x%x)", function(x) return string.char(tonumber(x, 16)) end)) end

local SIX = {}
for i = 1, 64 do SIX[("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"):byte(i)] = i - 1 end
-- Base64 to bytes
local function decode(s)
	local out, floor = {}, math.floor
	for i = 1, #s, 4 do
		local a, b, c, d = s:byte(i, i + 3)
		c, d = SIX[c], SIX[d]
		local n = SIX[a] * 262144 + SIX[b] * 4096 + (c or 0) * 64 + (d or 0)
		local x, y, z = floor(n / 65536), floor(n / 256) % 256, n % 256
		out[#out + 1] = d and string.char(x, y, z) or c and string.char(x, y) or string.char(x)
	end
	return table.concat(out)
end

-- The texture with these words for tuk i, or nil if there is nothing to show
function M.picture(i, words)
	if not html5 or words == "" then return end
	local t = made[i]
	if t and t.words == words then return t.path end
	local all = html5.run("tukWords.art('" .. escape(words) .. "')")
	if all == "" then return end
	local info = { type = graphics.TEXTURE_TYPE_2D, width = W, height = H, format = graphics.TEXTURE_FORMAT_RGBA, num_mip_maps = LEVELS }
	if not t then t = { path = hash("/words_" .. i .. ".texturec") }; resource.create_texture("/words_" .. i .. ".texturec", info) end
	local level = 0
	for one in all:gmatch("[^|]+") do
		local img = image.load_buffer(decode(one), { premultiply_alpha = true, flip_vertically = true })
		resource.set_texture(t.path, { type = info.type, width = img.width, height = img.height, format = img.type == image.TYPE_RGB and graphics.TEXTURE_FORMAT_RGB or info.format, mipmap = level }, img.buffer)
		level = level + 1
	end
	t.words = words; made[i] = t
	return t.path
end

-- The box to type in, over this part of the window; gives back the words in it
function M.read(box, first)
	if not html5 then return first end
	return unescape(html5.run(string.format("tukWords.show(%.5f,%.5f,%.5f,%.5f,'%s')", box[1], box[2], box[3], box[4], escape(first))))
end
function M.close() if html5 then html5.run("tukWords.hide()") end end
return M
