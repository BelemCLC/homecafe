# Quick start for reviewers

HomeCafe finds US homes to buy or rent and explains how each listing fits your search. You can adjust your preferences and compare up to three homes in a browser or inside ChatGPT.

### What you need

- Git, npm and [Node.js](https://nodejs.org/) 18 or newer. Use a current Node LTS release for the smoothest setup. The MCP Apps dependency declares Node 20+.
- For ChatGPT, use a paid plan with Developer mode enabled and permission to add custom MCP servers. The local preview works without ChatGPT.
- For the HTTPS link, install [cloudflared](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/). On macOS with Homebrew, run `brew install cloudflared`. On Windows, use the Cloudflare download page and make sure `cloudflared` is on your PATH.

### Start the demo

1. Open Terminal or PowerShell. The first command downloads the project from GitHub and the second opens its folder.

   ```sh
   git clone https://github.com/BelemCLC/homecafe.git
   cd homecafe
   ```

2. Install the project dependencies once.

   ```sh
   npm install
   ```

   **Optional live listings.** Skip this step to try fictional sample homes without an API key. For live listings, copy `.env.example` to `.env` in the project folder, add your own key after `REALTY_API_KEY=`, and save. See [Real listings](#real-listings) for setup and quota details.

3. Build the widget, start HomeCafe on port 8000 and open a temporary HTTPS tunnel.

   ```sh
   npm run demo
   ```

4. Leave the terminal open. Open the **Preview** link in the box. Try editing the location or switching a requirement to Flexible. If cloudflared is missing, you can still use the [local preview](http://localhost:8000/preview).

The tunnel is public. Anyone with the URL can use the demo and consume any configured API quota. Use example searches and press **Ctrl+C** in the demo terminal when finished to stop both the server and tunnel.

### Add HomeCafe to ChatGPT

1. In ChatGPT on the web, enable **Developer mode** in Settings under Apps → Advanced settings if required by your account.
2. Open [Plugins](https://chatgpt.com/plugins), select **+** or **Add**, then **Add custom MCP server**.
3. Name it **HomeCafe**, select the public HTTPS option and paste the entire **ChatGPT MCP URL** printed by the demo, including `/mcp`. Set **Authentication** to **None** if that field appears.
4. Review the connection, create the plugin and check that `search_homes` appears. In a new chat type `@` and choose **HomeCafe**. See [OpenAI’s connection guide](https://developers.openai.com/plugins/deploy/connect-chatgpt) for workspace-specific options.

### Three prompts to try

1. “Find a pet-friendly two-bedroom rental in Chicago under $1,500 a month.”
2. In the **same chat**, follow up with “also an in-unit gym”. Check that the earlier preferences remain and look for the Data check panel.
3. In a **new chat**, try “Find a three-bedroom home to buy in Austin under $600k. A garage would be nice.”

## How HomeCafe works

```text
ChatGPT → search_homes tool → scoring → widget
          POST /mcp            │         React in ChatGPT
          Express + MCP SDK    │         or GET /preview
                               └─ 12 ranked homes with per-criterion checks
```

ChatGPT interprets the conversation using field descriptions in `server/search.ts`. The server selects inventory from `server/homes.ts`, filters listing type and ranks by unmet must-haves, match points, then price. Near misses and unknowns can appear. The widget calls search_homes directly after an edit. In browser preview it uses GET /api/search with the same query parameters as /preview. The server returns the exact query with every result. Sorting and comparing use the current shortlist locally.

## Edit a search

- Select the city, enter a city and state or ZIP, then press Return. Separate multiple areas with a vertical bar. Clear the field to search across the US.
- Select a chip to adjust its value or priority. Choose Done, or Remove to drop it. Use + Add for new requirements. Switching Buy/Rent clears both price bounds to avoid mixing monthly and purchase budgets.
- Expand to edit several filters together. At widths up to 780px open Filters for the bottom sheet. Apply sends one search. Reset to my original ask restores the initial tool request. Recent locations last for this widget session.
- Edits wait 600 ms and share one request queue. A new edit supersedes an older pending edit. The widget keeps the previous cards while searching and sends updated search context to ChatGPT on success.
- Newest uses listing dates. Biggest price drop uses explicit listing reductions. Missing values sort last and unavailable sorts are disabled. Sample homes omit listing history.
- After updating the widget, restart the server, refresh HomeCafe in ChatGPT and open a new chat. Try Austin under $600k with 3+ beds. Change to Denver, raise the budget to $650k and add Garage as Flexible. Ask “What are my current search criteria?” to verify the context in ChatGPT.

## Run locally without a tunnel

1. From the project directory run `npm install` once to download dependencies.
2. Run `npm run dev` to build the self-contained widget and start the server on port 8000. Leave this window open for tool logs.
3. Open [health](http://localhost:8000/health). Expect `{"ok":true,"tool":"search_homes"}`. Open [preview](http://localhost:8000/preview) to see cards without ChatGPT.
4. For a code check, run `npm run typecheck` in another terminal window from the same directory. A clean run returns to the prompt without errors.

## Make a temporary HTTPS tunnel

The tunnel makes this unauthenticated demo public. Anyone with the URL can call the tool. Use fictional prompts, avoid sensitive information in logs and close the tunnel after the demo. Verify the local port belongs to HomeCafe first.

1. For separate server and tunnel processes, start `npm run dev` and open a second terminal in the project directory. Skip these steps if `npm run demo` is running.
2. Run `cloudflared --version` to confirm the tunnel program is installed. If missing and you use Homebrew, `brew install cloudflared` installs it.
3. Run `npm run tunnel` to forward a temporary public HTTPS address to port 8000. Leave this window open. Copy the URL ending in `.trycloudflare.com` from the output.
4. Append `/health` to that URL in your browser. Check for the same JSON as locally. Append `/preview` instead for the visual demo.
5. For ChatGPT, use the same base address ending in `/mcp`, for example `https://your-random-name.trycloudflare.com/mcp`. Replace the example hostname with yours.

If you already have ngrok configured, `ngrok http 8000` creates an alternative HTTPS tunnel. Use its HTTPS forwarding address with the same paths. HomeCafe accepts arbitrary valid Host names and uses JSON replies for MCP POSTs because [Cloudflare Quick Tunnels](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/) do not support server-sent events.

## Connect ChatGPT

1. Sign in to [ChatGPT Plugins](https://chatgpt.com/plugins). Select **+** and **Add custom MCP server**. Your workspace must permit custom servers.
2. Name it **HomeCafe**. For the description enter “Find and compare US homes for sale or rent.”
3. Under **Connection**, use the public HTTPS URL option. Paste the URL ending in `/mcp`. If asked for authentication, select **None**. The separate Secure MCP Tunnel option is for OpenAI-managed connections.
4. Review the risk warning and proceed only if you recognize your own URL. Select **Create as a plugin**. Verify that the discovered tool is **search_homes**.
5. Start a new conversation, type `@`, select HomeCafe and try “Find an affordable home in Austin for my family of five. A big yard is a must. Good schools and a short commute would be nice.”
6. Look in the first Terminal window for the UTC timestamp, tool name, arguments, source, listingType, rowsReceived, rowsKept, uniqueRows and homesReturned. For this prompt look for minBeds 3, minLotAcres 0.25, minSchoolRating 8 and maxCommuteMinutes 25, with schools and commute in flexible. ChatGPT chooses the arguments. These are suggested interpretations, not guaranteed outputs. The affordable estimate uses about 85% of the local sample median unless you specify a budget.

Example log for a simpler request

```json
{"time":"2026-12-18T19:20:01.487Z","tool":"search_homes","arguments":{"location":"Austin, TX"},"source":"sample","provider":"sample","listingType":"sale","rowsReceived":36,"rowsKept":36,"uniqueRows":36,"homesReturned":12}
```

## Refresh and stop

- For widget changes, run `npm run build` in a second terminal to regenerate `dist/homecafe.html`. Reload the preview.
- For server or tool changes, press Ctrl+C and restart `npm run demo`. Each new Quick Tunnel gets a new hostname. Replace the saved MCP URL or recreate the connection if editing is unavailable.
- In [ChatGPT Plugins](https://chatgpt.com/plugins), open HomeCafe, select **Refresh**, check the tool metadata and start a new chat. See [OpenAI’s connection and refresh instructions](https://developers.openai.com/plugins/deploy/connect-chatgpt).
- Press Ctrl+C once in the demo terminal to stop both processes. If you started the tunnel and server separately, stop the tunnel first, then the server.

## Troubleshooting

| Symptom | What to check |
|---|---|
| EADDRINUSE or an unfamiliar preview | Stop the app occupying port 8000 and rerun `npm run demo`. |
| Missing dist/homecafe.html | Run the dev command, which builds the widget before starting. |
| Tunnel returns 502 | Check [local health](http://localhost:8000/health) and the demo terminal. Confirm the tunnel points to port 8000. |
| Browser shows an MCP error at /mcp | Use /health in the browser. ChatGPT sends protocol requests to /mcp. |
| ChatGPT cannot find the tool | Verify the public /health URL and reconnect using the current HTTPS /mcp address. |
| Add custom MCP server is missing | Check your account and workspace permissions with the workspace owner. |
| Old widget or tool hints | Rebuild, restart, refresh the connection and start a new chat. |
| No log after changing a chip | Choose Done or Apply, then wait for the update. Browser previews use /api/search instead of MCP. Refresh the plugin if ChatGPT still shows the old widget. |

## Real listings

| Source in priority order | Coverage | Free plan | Photos | Environment variable |
|---|---|---|---|---|
| [US Real Estate Listings by apimaker](https://rapidapi.com/apimaker/api/us-real-estate-listings/details) | US sales and rentals, up to 42 per area | Basic, check current pricing and quota before subscribing | When supplied | `REALTY_API_KEY` |
| [RentCast](https://www.rentcast.io/api) | Active US sales and long-term rentals, up to 100 per area | 50 requests/month | No | `RENTCAST_API_KEY` |
| Sample | 23 seed metros plus generated locations | Unlimited local use | Illustrations | None |

The RapidAPI service is a third-party product. Review its terms, photo rights and permitted uses before a real launch.

### Try one request first

1. Open the RapidAPI link above. Confirm the publisher is **apimaker**, review the **Basic** plan and subscribe if the displayed price and limits suit you. In the Playground select the for-sale endpoint and copy **X-RapidAPI-Key**. Keep it private.
2. Copy `.env.example` to a file named `.env` in the project folder. Paste your key after `REALTY_API_KEY=` and save. Keep `.env` private. Git ignores it. An existing environment variable takes precedence over the file.
3. Run `npm run probe -- "Austin, TX"` to test the key with one request before starting the demo.

The probe shows the host, path, HTTP status, response keys, listing count, first listing keys and up to three mapped homes. Check for HTTP 200 **and** priced homes. With zero rows it prints up to 1,500 characters of response for diagnosis. Check for a subscription error even on HTTP 200. The probe never falls back or retries. It runs separately from the server cache.

4. To enable RentCast as a fallback, add `RENTCAST_API_KEY=` followed by your key on its own line in `.env`.
5. Restart `npm run demo` to load the settings. Check the startup source and open the [Austin preview](http://localhost:8000/preview?location=Austin%2C%20TX). The green badge identifies the provider that answered. A gray badge means sample data. Update the MCP URL after restarting the tunnel.
6. For sample mode, clear both keys in the file and the shell environment, then restart the demo.

### Request budget and limitations

- One uncached request per distinct area per attempted provider, up to five named areas in parallel. For **Across the US**, each live provider samples six metros (Atlanta, Dallas, Phoenix, Charlotte, Columbus and Denver). The sample fallback uses all 23 seed metros. This is a shortlist, not a comprehensive national inventory.
- Successful requests with identical URLs share a one-hour in-memory cache. Restarting clears it. Filters that change a URL cost a new request. The probe costs one additional request. Preview and ChatGPT share the running server cache.
- On a failed area request HomeCafe logs the reason and tries the entire search with the next configured provider. This keeps each result set tied to one source. A successful empty search stays empty. Failed requests are not cached. Both providers may charge for requests during fallback.
- Neither live integration supplies school scores or commute times. A question mark means unverified. Unknowns do not count as misses. RentCast also lacks feature tags in this integration.
- Anyone with your public tunnel URL can consume quota through /preview or /mcp. Set provider spending limits where available and close the tunnel after the demo. Keep keys out of code, chat, screenshots and URLs.

### Why not Zillow or a direct MLS feed?

Zillow retired its [legacy public API in 2021](https://search.r-project.org/CRAN/refmans/ZillowR/html/ZillowR-package.html). [Zillow Group's MLS and broker feeds](https://www.zillowgroup.com/developers/api/mls-broker-data/mls-listings/) use Bridge and require authorization. RESO defines data standards, not permission to redistribute listings. Access usually requires an agreement with the MLS, often through a member or licensed broker. [Zillow's terms](https://www.zillow.com/corporate/terms-of-use/) prohibit unauthorized automated scraping.


## Listing evidence

Open a card for the source description, match checklist, photos and facts. Up to eight distinct HTTPS photos are available here. The listing may report more. Only explicitly identified 3D tours get a 3D label. Open houses require usable start and end timestamps with an offset. The time zone is displayed. If the listing supplies no named zone the viewer’s time zone is used.

The median uses the displayed homes with positive square footage, excluding missing values. It compares asking prices per square foot (monthly for rentals) and is not a market estimate. The footer uses the oldest fetch time among the areas searched, including cache hits. Missing live tags are unverified. An unknown must-have prevents a confirmed fit but does not count as a miss. Select a question-mark chip for details.

Run `node --import tsx --test scripts/listings.test.ts` on Node 20+ to check the mapping, exclusions, median and cache without network requests.


## Saved homes and preview checks

Select a heart, then **Saved** to see saved homes in the current results. ChatGPT widget state stores listing IDs scoped to the source and listing type. Browser previews use local storage on that origin. If storage fails, the widget shows a session-only notice.

Use `/preview?theme=dark` or `/preview?theme=light` to check colors. Add `&state=loading` to inspect skeleton cards. These preview options still run a search. Start without provider keys for quota-free checks.

If a live search fails, HomeCafe tries the next configured provider. If all providers fail, it labels the sample fallback and offers Retry. Empty searches suggest a filter based on how many candidates it could recover. If the provider returned zero rows, HomeCafe can only suggest a filter to try.

## Follow-up searches

The MCP endpoint is stateless. Each call carries all active wants, including changes sent from the widget through model context. A follow-up can include a short `changeNote`. No previous visitor’s query is reused. If a want disappears, compare the two sets of arguments in the server log.

Open `/preview?location=Chicago%2C%20IL&listingType=rent&minBeds=2&features=pet%20friendly`, select **+ Add**, **In-unit gym**, then **Done**. To simulate a new tool card, append `,in-unit%20gym&changeNote=added%3A%20in-unit%20gym` to the original URL. Append `&state=loading` to inspect the pending chips.

Data check counts all distinct priced candidates of the requested listing type before exclusions and the 12-card limit. Explicit conflicts with required amenities are hidden. Missing information remains unverified. When most listings leave a must-have unverified, the default sort prioritizes evidence for those requirements. The confirmed-only action filters the visible shortlist without another provider request.

## Budget searches

A monthly price means rent. With no listing type, a budget below $10,000 defaults to rent. Explicit Buy or Rent choices remain in effect. For rental searches with a bedroom requirement, HomeCafe asks RapidAPI for prices up to 25% above the budget to find nearby alternatives in the same request. The actual budget still controls match status.

Apartment prices can be ranges. A range crossing the budget needs verification for that floor plan. The widget only suggests a new budget when a known price meets the other requirements. Each search logs one JSON line. Counts reflect the selected provider's batch, including on cache hits. For samples they count generated homes of the requested listing type.
