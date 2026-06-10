# Content Gain Analyzer 🚀

AI-powered web app to analyze your content against top competitors and get actionable insights using GLM 4.7 Flash.

## Features ✨

- **Auto-discovers top 10-15 competitors** for any topic
- **6 core content metrics:**
  - 📊 Information Gain Score (0-100)
  - 🎯 Keyword Placement Score
  - ✍️ Humanization Score
  - 📚 Content Depth Score
  - 📖 Readability Score
  - 🔍 SEO Optimization Score
- **Actionable insights:**
  - Unique elements in your content
  - Missing topics competitors cover
  - Specific recommendations
  - Word count comparison

## Tech Stack 🛠️

- **Next.js 14** (App Router)
- **TypeScript**
- **GLM 4.7 Flash API** (Zhipu AI)
- **Cheerio** (web scraping)
- **Vercel** (deployment)

## Setup Instructions 📋

### 1. Clone or Extract

```bash
cd content-gain-analyzer
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create `.env.local` file:

```bash
cp .env.example .env.local
```

Edit `.env.local`:

```env
GLM_API_KEY=your_actual_glm_api_key_here
GLM_API_BASE_URL=https://open.bigmodel.cn/api/paas/v4/chat/completions
```

**Get your GLM API key:**
- Go to https://open.bigmodel.cn/
- Sign up / login
- Create API key
- Copy key to `.env.local`

### 4. Run Locally

```bash
npm run dev
```

Open http://localhost:3000

## Deploy to Vercel 🌐

### Option A: Quick Deploy

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new)

1. Click button above
2. Connect GitHub repo
3. Add environment variables:
   - `GLM_API_KEY`
   - `GLM_API_BASE_URL`
4. Deploy!

### Option B: Manual Deploy

```bash
# Install Vercel CLI
npm i -g vercel

# Login
vercel login

# Deploy
vercel

# Add environment variables in Vercel dashboard:
# Settings > Environment Variables
```

## Usage 📝

1. **Enter topic** - The search query to find competitors
   - Example: "best running shoes for beginners"
   
2. **Paste your content** - The blog post you want to analyze

3. **Click Analyze** - Wait 30-60 seconds

4. **View results:**
   - 6 core scores (0-100 each)
   - Unique elements only you have
   - Missing topics you should add
   - Actionable recommendations

## How It Works 🔍

1. **Competitor Discovery** - Searches Google for top 10-15 results
2. **Content Extraction** - Scrapes full text from competitor pages
3. **AI Analysis** - GLM 4.7 Flash compares your content vs competitors
4. **Scoring** - Calculates 6 metrics based on:
   - Uniqueness
   - Keyword strategy
   - Writing style
   - Topic coverage
   - Readability
   - SEO structure
5. **Insights** - Identifies what makes you unique + what's missing

## Project Structure 📁

```
content-gain-analyzer/
├── app/
│   ├── api/analyze/route.ts    # API endpoint
│   ├── page.tsx                # Main UI
│   ├── layout.tsx             # Root layout
│   └── globals.css            # Styles
├── lib/
│   ├── types.ts               # TypeScript types
│   ├── glm-client.ts          # GLM API client
│   ├── competitor-fetcher.ts  # Web scraping
│   └── content-analyzer.ts    # Analysis engine
├── .env.example               # Environment template
├── package.json
└── README.md
```

## API Endpoints 🔌

### POST `/api/analyze`

**Request:**
```json
{
  "topic": "best running shoes",
  "content": "Your blog content here..."
}
```

**Response:**
```json
{
  "scores": {
    "informationGain": 75,
    "keywordPlacement": 82,
    "humanization": 88,
    "contentDepth": 79,
    "readability": 85,
    "seoOptimization": 73
  },
  "insights": {
    "uniqueElements": [...],
    "missingTopics": [...],
    "recommendations": [...],
    "competitorAvgWordCount": 2500,
    "yourWordCount": 2800
  },
  "competitorCount": 12,
  "processingTime": 45000
}
```

## Limitations ⚠️

- **Rate limits:** Google may block excessive scraping - use responsibly
- **Processing time:** 30-60 seconds per analysis
- **Vercel timeout:** Free tier has 10s function timeout, Pro/Enterprise needed for full analysis
- **GLM API costs:** Pay per token used

## Troubleshooting 🔧

### "GLM_API_KEY not configured"
- Make sure `.env.local` exists with valid API key
- In Vercel: add to Environment Variables in dashboard

### "Search failed" or "No competitors found"
- Try different topic/keywords
- Google may be rate-limiting - wait a few minutes

### Vercel timeout errors
- Upgrade to Pro plan (60s timeout)
- Or optimize competitor count in code (reduce from 15 to 10)

## Future Enhancements 🚀

- [ ] Custom competitor URLs (manual input)
- [ ] Batch analysis (multiple posts)
- [ ] Historical tracking
- [ ] Export to PDF/CSV
- [ ] Integration with SEO tools (GSC, Ahrefs)

## License 📄

MIT License - Use freely for personal/commercial projects

## Support 💬

For issues or questions:
- Open GitHub issue
- Contact: your-email@example.com

---

**Built with ❤️ for content creators**
