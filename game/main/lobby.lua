-- Getting friends into the same race: your name, a race's code, who's here, and staying connected.
-- What it knows is in hud.online for the display; main/game.script starts the races.
local link, hud = require "net.link", require "main.shared"
local M = {}
local me = { step = "form", name = "", code = "", field = "code", text = "", players = {} }
hud.online = me
local pending, give_up, retry, token, up

function M.open(name)
	me.name, me.step, me.text = me.name ~= "" and me.name or name or "", "form", ""
	if me.name == "" then me.field = "name" else me.field = "code" end
	if not link.works then me.text = "Racing with friends only works in the browser for now"
	elseif link.address() == "" then me.text = "No race server has been set up yet" end
end

local function connect(message, seconds)
	pending, give_up, retry, up = message, seconds, nil, false
	me.step = "wait"
	link.open(link.address())
end
function M.leave()
	link.shut()
	pending, retry, token = nil, nil, nil
	me.step, me.room, me.code, me.players, me.text, me.racing, me.lost = "form", nil, "", {}, "", false, false
end

-- Typing on the form
function M.type(text)
	if me.step ~= "form" then return end
	if me.field == "code" then me.code = (me.code .. text:upper():gsub("[^A-Z]", "")):sub(1, 4)
	else me.name = (me.name .. text:gsub("[^%w._-]", "")):sub(1, 10) end
	me.text = ""
end
function M.rub() if me.step == "form" then me[me.field] = me[me.field]:sub(1, -2) end end
function M.switch() if me.step == "form" then me.field = me.field == "code" and "name" or "code" end end
-- The host picks the route for everyone
function M.route(id) if me.step == "room" and me.host and not me.racing then link.send(json.encode({ t = "route", route = id })) end end
function M.enter(route, look)
	if me.step == "room" then if me.host and not me.racing then link.send('{"t":"start"}') end return end
	if me.step ~= "form" or not link.works or link.address() == "" then return end
	if me.name == "" then me.field, me.text = "name", "Type your name first" return end
	if #me.code > 0 and #me.code < 4 then me.text = "The code has four letters" return end
	me.text = "Connecting...  (a sleeping server can take a minute to wake up)"
	connect(#me.code == 4 and { t = "join", code = me.code, name = me.name, look = { look[1], 0 }, words = look[2] } or { t = "create", name = me.name, route = route, look = { look[1], 0 }, words = look[2] }, 90)
end

-- Reads what came in. on_start(message) begins a race; on_line(line) takes the race's own news.
function M.update(dt, on_start, on_line)
	if not link.works or me.step == "form" then return end
	if not up then
		give_up = give_up - dt
		if give_up <= 0 then local why = me.room and "Lost the connection to the race" or "Can't reach the race server"; M.leave(); me.text = why; return true end
		if retry then retry = retry - dt end
		if retry and retry <= 0 then retry = nil; link.open(link.address()) end
	end
	for _, line in ipairs(link.poll()) do
		local first = line:sub(1, 1)
		if line == "!open" then up = true; link.send(json.encode(pending))
		elseif line == "!close" then
			-- Try again: the server may be waking up, or our connection dropped for a moment
			if me.room then pending, give_up, me.lost = { t = "join", code = me.room, name = me.name, token = token }, me.lost and give_up or 45, true end
			up, retry = false, 2
		elseif first == "s" then on_line(line)
		elseif first == "{" then
			local ok, m = pcall(json.decode, line)
			if ok and m.t == "room" then
				me.step, me.room, me.host, me.players, me.racing, me.lost, me.text, token = "room", m.code, m.host, m.players, m.racing, false, "", m.token
				me.invite, me.route = link.invite(m.code), m.route or "pettah"
			elseif ok and m.t == "start" then on_start(m)
			elseif ok and m.t == "error" then
				if me.step == "room" and not me.lost then me.text = m.text
				else M.leave(); me.text = m.text; return true end
			end
		end
	end
end

return M
