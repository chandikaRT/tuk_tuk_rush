-- Makes the race lines from sim/wire.lua short by sending only what changed since the line before.
-- (Hosts like Render take WebSocket's own compression away.) Every line must be read, in order.
-- A changed part is written as differences in base 36; a capital letter skips numbers that stayed the same (A = 1).
local M = {}
local floor, concat = math.floor, table.concat
local DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz"
local LISTS = { [2] = true, [3] = true, [4] = true }     -- order, hazards and props: whole or not at all
local TUKS = 12                                          -- parts up to here have fixed places; traffic after it goes by its id

local function base36(n)
	if n == 0 then return "0" end
	local s, sign = "", n < 0 and "-" or ""
	n = math.abs(n)
	while n > 0 do local d = n % 36; s = DIGITS:sub(d + 1, d + 1) .. s; n = floor(n / 36) end
	return sign .. s
end
local function parts(line) local l = {}; for p in (line .. ";"):gmatch("([^;]*);") do l[#l + 1] = p end; return l end
local function numbers(s) local n = {}; for v in s:gmatch("-?%d+") do n[#n + 1] = tonumber(v) end; return n end
local function by_id(l) local t = {}; for i = TUKS + 1, #l do t[l[i]:match("^%d+") or ""] = l[i] end; return t end

function M.pack(before, line)
	local old, new = parts(before), parts(line)
	local ids, out = by_id(old), {}
	for i, p in ipairs(new) do
		local id = i > TUKS and p:match("^%d+") or nil
		local was = i <= TUKS and old[i] or id and ids[id]
		if LISTS[i] then out[i] = p == was and "" or "!" .. p
		else
			local a, b = was and numbers(was) or {}, numbers(p)
			if #a ~= #b then out[i] = "!" .. p
			else
				local t, skip, number = {}, 0, false
				for k = 1, #b do
					local d = b[k] - a[k]
					if d == 0 then skip = skip + 1
					else
						while skip > 0 do local n = math.min(skip, 26); t[#t + 1] = string.char(64 + n); skip = skip - n; number = false end
						if number and d > 0 then t[#t + 1] = "," end
						t[#t + 1] = base36(d); number = true
					end
				end
				out[i] = (id and base36(tonumber(id)) .. ":" or "") .. concat(t)
			end
		end
	end
	return "=" .. concat(out, ";")
end

function M.unpack(before, line)
	if line:sub(1, 1) ~= "=" then return line end          -- a whole one
	if not before then return end
	local old = parts(before)
	local ids, out = by_id(old), {}
	for i, p in ipairs(parts(line:sub(2))) do
		if p:sub(1, 1) == "!" then out[i] = p:sub(2)
		else
			local was = old[i]
			if i > TUKS then
				local id, rest = p:match("^(%w+):(.*)$")
				if not id then return end
				was, p = ids[string.format("%d", tonumber(id, 36))], rest
			end
			if not was then return end
			if p == "" then out[i] = was
			else
				local n, k, at = numbers(was), 1, 1
				while at <= #p do
					local c = p:byte(at)
					if c >= 65 and c <= 90 then k = k + c - 64; at = at + 1
					elseif c == 44 then at = at + 1
					else
						local sign, digits = p:match("^(%-?)([0-9a-z]+)", at)
						if not digits or not n[k] then return end
						n[k] = n[k] + (sign == "-" and -1 or 1) * tonumber(digits, 36)
						k, at = k + 1, at + #sign + #digits
					end
				end
				for j = 1, #n do n[j] = string.format("%d", n[j]) end
				out[i] = concat(n, ",")
			end
		end
	end
	return concat(out, ";")
end
return M
