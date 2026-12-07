require('dotenv').config();
const http = require('http');
const { Telegraf } = require('telegraf');
const axios = require('axios');

const PORT = process.env.PORT || 3000;
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('KGS Double Diamond Checker Bot (G2Bulk Powered) is Running!\n');
}).listen(PORT, () => console.log(`Server listening on port ${PORT}`));

const bot = new Telegraf(process.env.BOT_TOKEN);

const G2BULK_API_KEY = process.env.G2BULK_API_KEY;
const G2BULK_BASE_URL = process.env.G2BULK_BASE_URL || 'https://api.g2bulk.com/v1';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ၁။ G2Bulk API မှတစ်ဆင့် MLBB Player IGN, Region နှင့် 2X Eligibility စစ်ဆေးခြင်း
async function checkWithG2Bulk(userId, zoneId) {
  if (!G2BULK_API_KEY) return null;

  const headers = {
    'Authorization': `Bearer ${G2BULK_API_KEY}`,
    'X-API-Key': G2BULK_API_KEY,
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };

  // G2Bulk Player Check / Account Validation Endpoints
  const checkEndpoints = [
    {
      method: 'post',
      url: `${G2BULK_BASE_URL}/games/mlbb/check-player`,
      data: { user_id: String(userId), zone_id: String(zoneId), server_id: String(zoneId) },
    },
    {
      method: 'post',
      url: `${G2BULK_BASE_URL}/check-role`,
      data: { game: 'mlbb', user_id: String(userId), zone_id: String(zoneId) },
    },
    {
      method: 'get',
      url: `${G2BULK_BASE_URL}/games/mlbb/player?user_id=${userId}&zone_id=${zoneId}`,
    },
  ];

  for (const ep of checkEndpoints) {
    try {
      const res = ep.method === 'post'
        ? await axios.post(ep.url, ep.data, { headers, timeout: 8000 })
        : await axios.get(ep.url, { headers, timeout: 8000 });

      const d = res.data?.data || res.data;
      const ign = d?.username || d?.nickname || d?.ign || d?.name || d?.player_name;

      if (ign) {
        return {
          ign: String(ign).trim(),
          region: d?.region || d?.country || d?.server || null,
          doubleDiamonds: d?.double_diamonds || d?.bonus_2x || null,
        };
      }
    } catch (e) {
      // နောက် Endpoint တစ်ခု စမ်းမည်
    }
  }

  return null;
}

// ၂။ 2X Bonus ၄ မျိုးလုံး စစ်ဆေးခြင်း (G2Bulk Data ပါလာလျှင် တိုက်ရိုက်သုံး၊ မပါလျှင် Multi-Endpoint ခွဲစစ်)
async function checkDoubleDiamondStatus(userId, zoneId) {
  const g2Data = await checkWithG2Bulk(userId, zoneId);
  let ign = g2Data?.ign || null;
  const region = g2Data?.region || null;

  const packages = [
    { label: '50 + 50 Dia', key: '50', ids: ['212', '27598', '13'] },
    { label: '150 + 150 Dia', key: '150', ids: ['213', '27599', '23'] },
    { label: '250 + 250 Dia', key: '250', ids: ['214', '27600', '25'] },
    { label: '500 + 500 Dia', key: '500', ids: ['215', '27601', '26'] },
  ];

  // G2Bulk API က 2X Data တိုက်ရိုက်ပြန်ပေးထားပါက ချက်ချင်းပြန်ပေးမည်
  if (g2Data?.doubleDiamonds && typeof g2Data.doubleDiamonds === 'object') {
    const results = packages.map((pkg) => {
      const val = g2Data.doubleDiamonds[pkg.key] ?? g2Data.doubleDiamonds[pkg.label];
      return {
        label: pkg.label,
        status: val === true || val === 'available' ? 'AVAILABLE' : 'CLAIMED',
      };
    });
    return { ign, region, results, source: 'G2Bulk API' };
  }

  // G2Bulk မှ IGN/Region ရပြီးနောက် 2X ၄ မျိုးလုံးကို Endpoint ခွဲ၍ စစ်ဆေးခြင်း
  const endpoints = [
    { url: 'https://order-sg.codashop.com/initPayment.action', lang: 'en_US' },
    { url: 'https://order-sg.codashop.com/initPayment.action', lang: 'my_MM' },
    { url: 'https://order-id.codashop.com/initPayment.action', lang: 'id_ID' },
    { url: 'https://order-ph.codashop.com/initPayment.action', lang: 'en_PH' },
  ];

  const results = [];

  for (let i = 0; i < packages.length; i++) {
    const pkg = packages[i];
    const ep = endpoints[i % endpoints.length];
    let status = 'UNKNOWN';

    for (const pid of pkg.ids) {
      try {
        const payload = new URLSearchParams({
          'voucherPricePoint.id': pid,
          'voucherPricePoint.price': '1000',
          'voucherPricePoint.variablePrice': '0',
          'user.userId': String(userId),
          'user.zoneId': String(zoneId),
          'voucherTypeName': 'MOBILE_LEGENDS',
          'shopLang': ep.lang,
        });

        const res = await axios.post(ep.url, payload.toString(), {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            'Origin': 'https://www.codashop.com',
            'Referer': 'https://www.codashop.com/',
            'User-Agent': `Mozilla/5.0 (Linux; Android 13; SM-G99${i}B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36`,
          },
          timeout: 8000,
        });

        const data = res.data;
        const rawText = JSON.stringify(data || {}).toLowerCase();
        const code = String(data?.RESULT_CODE || '');

        if (!ign && data?.confirmationFields?.username) {
          ign = decodeURIComponent(data.confirmationFields.username.replace(/\+/g, ' '));
        }

        if (
          code === '10004' ||
          rawText.includes('limit') ||
          rawText.includes('exceed') ||
          rawText.includes('already')
        ) {
          status = 'CLAIMED';
          break;
        }

        if (code === '10001' || data?.success === true || Boolean(data?.confirmationFields?.username)) {
          status = 'AVAILABLE';
          break;
        }
      } catch (e) {}
      await sleep(200);
    }

    results.push({ label: pkg.label, status });
    await sleep(300);
  }

  // Fallback IGN
  if (!ign) {
    try {
      const fb = await axios.get(`https://api.isan.eu.org/nickname/ml?id=${userId}&zone=${zoneId}`, { timeout: 6000 });
      ign = fb.data?.name || fb.data?.data?.username || null;
    } catch (e) {}
  }

  if (!ign) {
    throw new Error('အကောင့်ရှာမတွေ့ပါ — User ID နှင့် Zone ID မှန်ကန်ကြောင်း ပြန်စစ်ပါ။');
  }

  return {
    ign,
    region,
    results,
    source: g2Data ? 'G2Bulk + KGS Checker' : 'KGS Checker',
  };
}

bot.hears(/^(?:\/2x|2x)?\s*(\d{5,12})[\s\(\)\-]+(\d{3,6})\)?$/i, async (ctx) => {
  const userId = ctx.match[1];
  const zoneId = ctx.match[2];

  const loadingMsg = await ctx.reply(
    `🔍 *MLBB 2X Bonus စစ်ဆေးနေပါသည်...*\n🆔 ID: \`${userId} (${zoneId})\``,
    { parse_mode: 'Markdown', reply_to_message_id: ctx.message.message_id }
  );

  try {
    const { ign, region, results, source } = await checkDoubleDiamondStatus(userId, zoneId);

    const statusLines = results
      .map((r) => {
        if (r.status === 'AVAILABLE') return `🔹 *${r.label}:* ✅ ကျန်သေးသည် (Available)`;
        if (r.status === 'CLAIMED') return `🔹 *${r.label}:* ❌ ဝယ်ပြီးသား (Claimed)`;
        return `🔹 *${r.label}:* ⚠️ စစ်ဆေးမှု ခေတ္တပိတ်ထားသည်`;
      })
      .join('\n');

    const regionLine = region ? `🌍 *Region:* \`${region}\`\n` : '';

    const replyText =
      `💎 *MLBB Double Diamond (2X) Result*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `👤 *IGN:* \`${ign}\`\n` +
      `🆔 *ID:* \`${userId} (${zoneId})\`\n` +
      `${regionLine}` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `${statusLines}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `⚡ Powered by *${source}*`;

    await ctx.telegram.editMessageText(
      ctx.chat.id,
      loadingMsg.message_id,
      undefined,
      replyText,
      { parse_mode: 'Markdown' }
    );
  } catch (error) {
    await ctx.telegram.editMessageText(
      ctx.chat.id,
      loadingMsg.message_id,
      undefined,
      `⚠️ *စစ်ဆေး၍ မရပါ*\n${error.message}`,
      { parse_mode: 'Markdown' }
    );
  }
});

bot.command(['start', 'help'], (ctx) => {
  ctx.reply(
    `💎 *KGS Double Diamond (2X) Checker*\n\n` +
    `Group ထဲတွင် အောက်ပါပုံစံများဖြင့် စစ်နိုင်ပါသည်:\n` +
    `👉 \`2x 250273787 9298\`\n` +
    `👉 \`250273787(9298)\``,
    { parse_mode: 'Markdown' }
  );
});

bot.launch().then(() => console.log('KGS 2X Checker Bot is running!'));

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
