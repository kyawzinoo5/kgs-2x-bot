require('dotenv').config();
const http = require('http');
const { Telegraf } = require('telegraf');
const axios = require('axios');

// Render Free Web Service အတွက် Health Check Server
const PORT = process.env.PORT || 3000;
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('KGS Double Diamond Checker Bot is Running!\n');
}).listen(PORT, () => console.log(`Server listening on port ${PORT}`));

const bot = new Telegraf(process.env.BOT_TOKEN);

// Codashop Official Endpoint မှ IGN နှင့် 2X Bonus Status တိုက်ရိုက်စစ်ဆေးခြင်း
async function checkDoubleDiamondReal(userId, zoneId) {
  const doubleDiaPackages = [
    { label: '50 + 50 Dia', productId: '212' },
    { label: '150 + 150 Dia', productId: '213' },
    { label: '250 + 250 Dia', productId: '214' },
    { label: '500 + 500 Dia', productId: '215' },
  ];

  let ign = null;
  const results = [];

  for (const pkg of doubleDiaPackages) {
    try {
      const payload = new URLSearchParams({
        'voucherPricePoint.id': pkg.productId,
        'voucherPricePoint.price': '1000',
        'voucherPricePoint.variablePrice': '0',
        'user.userId': String(userId),
        'user.zoneId': String(zoneId),
        'voucherTypeName': 'MOBILE_LEGENDS',
        'shopLang': 'en_US',
      });

      const res = await axios.post(
        'https://order-sg.codashop.com/initPayment.action',
        payload.toString(),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            'Origin': 'https://www.codashop.com',
            'Referer': 'https://www.codashop.com/',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          },
          timeout: 10000,
        }
      );

      const data = res.data;
      const rawText = JSON.stringify(data).toLowerCase();

      // ဂိမ်းထဲက IGN အစစ်ကို ဆွဲထုတ်ခြင်း
      if (!ign && data?.confirmationFields?.username) {
        ign = decodeURIComponent(data.confirmationFields.username.replace(/\+/g, ' '));
      }

      // ဝယ်ပြီးသား (Claimed) ဟုတ်/မဟုတ် Server Response စစ်ဆေးခြင်း
      const isClaimed =
        rawText.includes('limit') ||
        rawText.includes('exceed') ||
        rawText.includes('already') ||
        data?.RESULT_CODE === '10004';

      const isValidAccount =
        data?.RESULT_CODE === '10001' ||
        data?.success === true ||
        Boolean(data?.confirmationFields?.username);

      results.push({
        label: pkg.label,
        available: isValidAccount && !isClaimed,
      });
    } catch (err) {
      results.push({
        label: pkg.label,
        available: false,
      });
    }
  }

  if (!ign) {
    throw new Error('အကောင့်ရှာမတွေ့ပါ — User ID နှင့် Zone ID မှန်ကန်ကြောင်း ပြန်စစ်ပါ။');
  }

  return { ign, results };
}

// Group ထဲတွင် "2x 123456789 2001" သို့မဟုတ် "/2x 123456789 (2001)" ရိုက်လျှင် စစ်ပေးခြင်း
bot.hears(/^(?:\/2x|2x)\s+(\d+)[\s\(\)\-]+(\d+)\)?$/i, async (ctx) => {
  const userId = ctx.match[1];
  const zoneId = ctx.match[2];

  const loadingMsg = await ctx.reply(
    `🔍 *MLBB 2X Bonus စစ်ဆေးနေပါသည်...*\n🆔 ID: \`${userId} (${zoneId})\``,
    { parse_mode: 'Markdown', reply_to_message_id: ctx.message.message_id }
  );

  try {
    const { ign, results } = await checkDoubleDiamondReal(userId, zoneId);

    const statusLines = results
      .map((r) => `🔹 *${r.label}:* ${r.available ? '✅ ကျန်သေးသည် (Available)' : '❌ ဝယ်ပြီးသား (Claimed)'}`)
      .join('\n');

    const replyText =
      `💎 *MLBB Double Diamond (2X) Result*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `👤 *IGN:* \`${ign}\`\n` +
      `🆔 *ID:* \`${userId} (${zoneId})\`\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `${statusLines}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `⚡ Checked by *KGS 2X Checker*`;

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
    `Group ထဲတွင် အောက်ပါအတိုင်း ရိုက်ပြီး 2X ကျန်/မကျန် စစ်နိုင်ပါသည်:\n` +
    `👉 \`2x 123456789 2001\`\n` +
    `👉 \`/2x 123456789 (2001)\``,
    { parse_mode: 'Markdown' }
  );
});

bot.launch().then(() => console.log('KGS 2X Checker Bot is running!'));

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
