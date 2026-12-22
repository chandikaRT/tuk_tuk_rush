-- The connection to the race server. In a browser this uses the page's own WebSocket.
-- (Phones and Windows need Defold's WebSocket extension: the same four functions, to be added with those versions.)
local M = { works = html5 ~= nil }

-- Lines build on each other, so none may be dropped. A page hidden for minutes lets go and joins again instead.
local JS = [[window.tukNet=window.tukNet||(function(){var ws=null,q=[],n={};
n.shut=function(){var w=ws;ws=null;q.length=0;if(w)w.close()};
n.open=function(u){n.shut();var w;try{w=ws=new WebSocket(u)}catch(e){q.push('!close');return}
w.onopen=function(){if(w===ws)q.push('!open')};
w.onclose=function(){if(w===ws){ws=null;q.push('!close')}};
w.onmessage=function(e){if(w!==ws||typeof e.data!=='string')return;q.push(e.data);
if(q.length>3000)w.close()}};
n.send=function(a){if(ws&&ws.readyState===1)ws.send(a[0])};
n.poll=function(){var r=q.join('\n');q.length=0;return r};return n})();'']]

local function js(code) return html5.run(code) end

-- Where the server is: game.project's tuk.server, or this computer while testing (?server=ws://... also works there)
function M.address()
	if not M.works then return "" end
	local here = js("location.hostname")
	if here == "localhost" or here == "127.0.0.1" then
		local asked = js("new URLSearchParams(location.search).get('server')||''")
		return asked ~= "" and asked or "ws://" .. here .. ":5180"
	end
	return sys.get_config_string("tuk.server", "")
end
function M.asked_room() return M.works and js("(new URLSearchParams(location.search).get('room')||'').toUpperCase().replace(/[^A-Z]/g,'').slice(0,4)") or "" end
function M.invite(code)
	-- inside another page, as on itch.io, our own address is no use to anyone
	if not M.works or js("window.self!==window.top") == "true" then return "" end
	return js("location.host+location.pathname+'?room=" .. code .. "'")
end

function M.open(url) js(JS); js("tukNet.open(" .. json.encode({ url }) .. "[0]);''") end
function M.shut() if M.works then js("window.tukNet&&tukNet.shut();''") end end
function M.send(text) js("tukNet.send(" .. json.encode({ text }) .. ");''") end
function M.poll()
	local all = js("window.tukNet?tukNet.poll():''")
	local list = {}
	for line in all:gmatch("[^\n]+") do list[#list + 1] = line end
	return list
end
return M
