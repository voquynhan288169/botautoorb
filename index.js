// --- ĐOẠN CODE BỔ SUNG ĐỂ CHẠY TRÊN RENDER ---
const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.get('/', (req, res) => {
  res.send('⚡ Auto Quest Bot is running smoothly on Render!');
});

app.listen(PORT, () => {
  console.log(`[System] Web Server mồi đang hoạt động tại cổng ${PORT}`);
});
// ---------------------------------------------

// index.js - Discord Bot Controller (Full Integrated & 100% Working)
const { 
    Client, 
    GatewayIntentBits, 
    EmbedBuilder, 
    ActionRowBuilder, 
    ButtonBuilder, 
    ButtonStyle,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    StringSelectMenuBuilder,
    InteractionType,
    AttachmentBuilder
} = require('discord.js');
const axios = require('axios');
const QRCode = require('qrcode');
const WebSocket = require('ws');
const crypto = require('crypto');
const config = require('./config');
const { startRunner, getGlobalStats } = require('./runner');
let saveUserTokenToConfig = () => {};
try {
    const deployCmds = require('./deploy-commands');
    if (deployCmds.saveUserTokenToConfig) {
        saveUserTokenToConfig = deployCmds.saveUserTokenToConfig;
    }
} catch (err) {
    console.log('[System] Bỏ qua module deploy-commands (chỉ lưu token trong phiên chạy).');
}

const bot = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages
    ]
});

const qrSessions = new Map();
const userStates = new Map();   
const userTokens = new Map();   

const SUPPORTED_TASK_TYPES = ["WATCH_VIDEO", "WATCH_VIDEO_ON_MOBILE", "PLAY_ON_DESKTOP", "STREAM_ON_DESKTOP", "PLAY_ACTIVITY"];

// Cấu hình dữ liệu 32 Quốc gia & Locale chuẩn thực tế của Discord
const REGIONS_DATA = {
    // Nhóm 1: Châu Á - Châu Mỹ - Châu Úc
    VN: { name: 'Vietnam (Việt Nam)', locale: 'vi', flag: '🇻🇳', group: 1 },
    US: { name: 'United States (Hoa Kỳ)', locale: 'en-US', flag: '🇺🇸', group: 1 },
    CA: { name: 'Canada (Canada)', locale: 'en-US', flag: '🇨🇦', group: 1 },
    BR: { name: 'Brazil (Brazil)', locale: 'pt-BR', flag: '🇧🇷', group: 1 },
    JP: { name: 'Japan (Nhật Bản)', locale: 'ja', flag: '🇯🇵', group: 1 },
    KR: { name: 'South Korea (Hàn Quốc)', locale: 'ko', flag: '🇰🇷', group: 1 },
    AU: { name: 'Australia (Úc)', locale: 'en-GB', flag: '🇦🇺', group: 1 },
    MX: { name: 'Mexico (Mexico)', locale: 'es-419', flag: '🇲🇽', group: 1 },
    IN: { name: 'India (Ấn Độ)', locale: 'hi', flag: '🇮🇳', group: 1 },
    NZ: { name: 'New Zealand (New Zealand)', locale: 'en-GB', flag: '🇳🇿', group: 1 },
    HK: { name: 'Hong Kong (Hồng Kông)', locale: 'zh-TW', flag: '🇭🇰', group: 1 },
    CN: { name: 'China (Trung Quốc)', locale: 'zh-CN', flag: '🇨🇳', group: 1 },
    SG: { name: 'Singapore (Singapore)', locale: 'en-GB', flag: '🇸🇬', group: 1 },

    // Nhóm 2: Châu Âu
    GB: { name: 'United Kingdom (Vương quốc Anh)', locale: 'en-GB', flag: '🇬🇧', group: 2 },
    DE: { name: 'Germany (Đức)', locale: 'de', flag: '🇩🇪', group: 2 },
    FR: { name: 'France (Pháp)', locale: 'fr', flag: '🇫🇷', group: 2 },
    ES: { name: 'Spain (Tây Ban Nha)', locale: 'es-ES', flag: '🇪🇸', group: 2 },
    IT: { name: 'Italy (Ý)', locale: 'it', flag: '🇮🇹', group: 2 },
    NL: { name: 'Netherlands (Hà Lan)', locale: 'nl', flag: '🇳🇱', group: 2 },
    SE: { name: 'Sweden (Thụy Điển)', locale: 'sv-SE', flag: '🇸🇪', group: 2 },
    NO: { name: 'Norway (Na Uy)', locale: 'no', flag: '🇳🇴', group: 2 },
    FI: { name: 'Finland (Phần Lan)', locale: 'fi', flag: '🇫🇮', group: 2 },
    PL: { name: 'Poland (Ba Lan)', locale: 'pl', flag: '🇵🇱', group: 2 },
    CZ: { name: 'Czechia (Cộng hòa Séc)', locale: 'cs', flag: '🇨🇿', group: 2 },
    HU: { name: 'Hungary (Hungary)', locale: 'hu', flag: '🇭🇺', group: 2 },
    AT: { name: 'Austria (Áo)', locale: 'de', flag: '🇦🇹', group: 2 },
    CH: { name: 'Switzerland (Thụy Sĩ)', locale: 'de', flag: '🇨🇭', group: 2 },
    BE: { name: 'Belgium (Bỉ)', locale: 'fr', flag: '🇧🇪', group: 2 },
    PT: { name: 'Portugal (Bồ Đào Nha)', locale: 'pt-BR', flag: '🇵🇹', group: 2 },
    IE: { name: 'Ireland (Ireland)', locale: 'en-GB', flag: '🇮🇪', group: 2 },
    DK: { name: 'Denmark (Đan Mạch)', locale: 'da', flag: '🇩🇰', group: 2 },
    SK: { name: 'Slovakia (Slovakia)', locale: 'cs', flag: '🇸🇰', group: 2 }
};

if (config.USER_TOKENS) {
    for (const [uid, tokenVal] of Object.entries(config.USER_TOKENS)) {
        userTokens.set(uid, tokenVal);
    }
}

function getUserState(userId) {
    if (!userStates.has(userId)) {
        userStates.set(userId, {
            isRunning: false,
            username: 'N/A',
            avatarUrl: null,
            region: 'VN',
            startTime: Date.now(),
            quests: [],
            logs: [],
            totalOrbs: 0
        });
    }
    return userStates.get(userId);
}

function createUserApi(userId) {
    const token = userTokens.get(userId) || config.USER_DISCORD_TOKEN;
    if (!token) return null;

    const state = getUserState(userId);
    const regionInfo = REGIONS_DATA[state.region] || REGIONS_DATA.VN;

    return axios.create({
        baseURL: 'https://discord.com/api/v9',
        headers: {
            'Authorization': token,
            'Content-Type': 'application/json',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Discord/1.0.9168 Chrome/128.0.6613.186 Electron/32.2.7 Safari/537.36',
            'X-Discord-Locale': regionInfo.locale
        }
    });
}

function makeProgressBar(percent, length = 10) {
    const filled = Math.round((percent / 100) * length);
    const empty = length - filled;
    return '🟩'.repeat(filled) + '⬛'.repeat(empty);
}

function calculateEstimatedTime(quests) {
    let maxRemainingSeconds = 0;
    for (const q of quests) {
        if (!q.isCompleted) {
            const remaining = Math.max(0, q.target - q.current);
            if (remaining > maxRemainingSeconds) {
                maxRemainingSeconds = remaining;
            }
        }
    }
    if (maxRemainingSeconds === 0) return "Hoàn tất!";
    const mins = Math.floor(maxRemainingSeconds / 60);
    const secs = maxRemainingSeconds % 60;
    return `${mins}m ${secs < 10 ? '0' + secs : secs}s`;
}

function buildDashboardEmbed(state) {
    const totalQuests = state.quests.length || 0;
    const completedCount = state.quests.filter(q => q.isCompleted).length;
    const overallPercent = totalQuests > 0 ? Math.min(100, Math.round((completedCount / totalQuests) * 100)) : 0;

    const elapsedSecs = Math.floor((Date.now() - state.startTime) / 1000);
    const mins = Math.floor(elapsedSecs / 60);
    const secs = elapsedSecs % 60;
    const timeStr = `${mins}m ${secs < 10 ? '0' + secs : secs}s`;
    const etaStr = state.isRunning ? calculateEstimatedTime(state.quests) : "Đã tạm dừng";

    const regionInfo = REGIONS_DATA[state.region] || REGIONS_DATA.VN;

    const statusTitle = state.isRunning 
        ? `⚡ BẢNG ĐIỀU KHIỂN AUTO QUEST` 
        : `⏸️ BẢNG ĐIỀU KHIỂN - TẠM DỪNG`;

    let questListStr = "";
    if (state.quests.length === 0) {
        questListStr = "```yaml\nChưa quét thấy nhiệm vụ nào khả dụng.\n```";
    } else {
        questListStr = state.quests.map(q => {
            const statusIcon = q.isCompleted ? "✅" : (q.percent > 0 ? "⏳" : "📌");
            const bar = makeProgressBar(q.percent, 8);
            return `${statusIcon} **${q.name}** (${q.taskName})\n┗ \`${bar}\` **${q.percent}%** \`(${q.current}s / ${q.target}s)\``;
        }).join('\n\n');
    }

    const logsStr = state.logs.length > 0 
        ? state.logs.slice(-5).join('\n') 
        : "Hệ thống đã sẵn sàng...";

    const embed = new EmbedBuilder()
        .setColor(state.isRunning ? '#57F287' : '#ED4245')
        .setTitle(statusTitle)
        .setDescription(
            `👤 **Tài khoản:** \`@${state.username || 'N/A'}\` | 🌍 **Vùng:** ${regionInfo.flag} \`${state.region}\`\n` +
            `🎯 **Tiến độ tổng:** \`${completedCount}/${totalQuests}\` (\`${overallPercent}%\`)\n` +
            `⏱️ **Đã chạy:** \`${timeStr}\` | 🏁 **Dự kiến:** \`${etaStr}\`\n` +
            `💎 **Orbs tích lũy:** \`+${state.totalOrbs || 0}\` Orbs\n` +
            `━━━━━━━━━━━━━━━━━━━━━━━━━━━`
        )
        .addFields(
            { name: '📋 Danh sách Nhiệm vụ', value: questListStr, inline: false },
            { name: '⚡ Nhật ký Hoạt động', value: `\`\`\`prolog\n${logsStr}\n\`\`\``, inline: false }
        )
        .setFooter({ text: 'Discord Automation Engine • Auto Quest Pro • ' + new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) })
        .setTimestamp();

    if (state.avatarUrl) {
        embed.setThumbnail(state.avatarUrl);
    }

    return embed;
}

function buildDashboardButtons(isRunning) {
    return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId('btn_start_action')
            .setLabel('Khởi chạy Quest')
            .setEmoji('🚀')
            .setStyle(ButtonStyle.Success)
            .setDisabled(isRunning),
        new ButtonBuilder()
            .setCustomId('btn_stop')
            .setLabel('Dừng tiến trình')
            .setEmoji('⏹️')
            .setStyle(ButtonStyle.Danger)
            .setDisabled(!isRunning),
        new ButtonBuilder()
            .setCustomId('btn_refresh')
            .setLabel('Làm mới')
            .setEmoji('🔄')
            .setStyle(ButtonStyle.Secondary)
    );
}

// ============================================================
// PHẦN GIAO DIỆN UI ĐĂNG NHẬP & XÁC THỰC (INTRO, MODAL, QR, GUIDE)
// ============================================================

async function sendIntroMenu(interaction) {
    const userAvatar = interaction.user.displayAvatarURL({ dynamic: true });
    const userName = interaction.user.username;
    const botAvatar = bot.user.displayAvatarURL({ dynamic: true });

    const introEmbed = new EmbedBuilder()
        .setColor('#5865F2')
        .setAuthor({ name: `Thực thi bởi: ${userName}`, iconURL: userAvatar })
        .setThumbnail(botAvatar)
        .setTitle(`🛡️ HỆ THỐNG NOLE DEV MRS || AUTO ORB QUEST - TRUNG TÂM XÁC THỰC`)
        .setDescription(
            `Chào mừng bạn đến với hệ thống tự động hóa **Discord Quest Automation**!\n\n` +
            `👤 **Thông tin nhà phát triển:**\n` +
            `• Tác giả: **dev.mrs** (Hoạt động độc lập, không thuộc team/tổ chức nào).\n` +
            `• Discord ID: \`1223617384049279057\`\n\n` +
            `Vui lòng chọn phương thức kết nối tài khoản bên dưới để bắt đầu cày Quest tự động:`
        )
        .addFields(
            { name: '🔑 Nhập Token', value: 'Nhập trực tiếp User Token của bạn để bắt đầu.', inline: false },
            { name: '📱 Quét mã QR', value: 'Xác thực an toàn qua ứng dụng Discord Mobile.', inline: false },
            { name: '🌍 Chuyển vùng VPN', value: 'Dùng lệnh `/setregion` để chọn quốc gia cày Quest độc quyền.', inline: false }
        )
        .setFooter({ text: 'Hệ thống tự động hóa an toàn • Auto Quest Engine' });

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('btn_login_token').setLabel('Nhập User Token').setEmoji('🔑').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId('btn_login_qr').setLabel('Quét Mã QR').setEmoji('📱').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId('btn_token_guide').setLabel('Hướng dẫn').setEmoji('📖').setStyle(ButtonStyle.Secondary)
    );

    if (interaction.replied || interaction.deferred) {
        await interaction.editReply({ embeds: [introEmbed], components: [row], files: [] });
    } else {
        await interaction.reply({ embeds: [introEmbed], components: [row], flags: 64 });
    }
}

async function sendTokenGuide(interaction) {
    const userAvatar = interaction.user.displayAvatarURL({ dynamic: true });
    const userName = interaction.user.username;

    const guideEmbed = new EmbedBuilder()
        .setColor('#F1C40F')
        .setAuthor({ name: `Yêu cầu từ: ${userName}`, iconURL: userAvatar })
        .setTitle('📖 HƯỚNG DẪN LẤY DISCORD USER TOKEN')
        .setDescription(
            'Thực hiện theo các bước chi tiết bên dưới:\n\n' +
            '**Bước 1:** Mở Discord trên trình duyệt Web (Chrome, Edge...).\n' +
            '**Bước 2:** Nhấn phím **`F12`** để mở bảng Console (Nhà phát triển).\n' +
            '**Bước 3:** Dán đoạn mã script chính xác sau vào Console và bấm `Enter`:\n' +
            '```javascript\n' +
            '(() => {\n' +
            '  let token = "";\n' +
            '  try {\n' +
            '    const modules = Object.values(\n' +
            '      webpackChunkdiscord_app.push([[Symbol()], {}, (require) => require.c])\n' +
            '    );\n' +
            '    for (const module of modules) {\n' +
            '      try {\n' +
            '        if (!module.exports || module.exports === window) continue;\n' +
            '        if (module.exports?.getToken) {\n' +
            '          token = module.exports.getToken();\n' +
            '          break;\n' +
            '        }\n' +
            '        for (const key in module.exports) {\n' +
            '          const value = module.exports[key];\n' +
            '          if (value?.getToken && value[Symbol.toStringTag] !== "IntlMessagesProxy") {\n' +
            '            token = value.getToken();\n' +
            '            break;\n' +
            '          }\n' +
            '        }\n' +
            '      } catch {}\n' +
            '      if (token) break;\n' +
            '    }\n' +
            '  } catch {}\n' +
            '  if (token) {\n' +
            '    window.prompt("🎉 Lấy Token thành công! Hãy copy đoạn mã dưới đây:", token);\n' +
            '  } else {\n' +
            '    alert("❌ Không thể lấy được Token! Hãy chắc chắn bạn đang ở trang Discord Web và đã đăng nhập.");\n' +
            '  }\n' +
            '})();\n' +
            '```\n' +
            '**Bước 4:** Copy chuỗi Token hiện ra trên màn hình, sau đó bấm nút bên dưới để dán vào Bot!'
        )
        .setFooter({ text: 'Lưu ý: Tuyệt đối không chia sẻ Token cho người khác!' });

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('btn_login_token').setLabel('Nhập Token Ngay').setEmoji('🔑').setStyle(ButtonStyle.Primary)
    );

    if (interaction.replied || interaction.deferred) {
        await interaction.followUp({ embeds: [guideEmbed], components: [row], flags: 64 });
    } else {
        await interaction.reply({ embeds: [guideEmbed], components: [row], flags: 64 });
    }
}

function buildTokenModal() {
    const modal = new ModalBuilder()
        .setCustomId('modal_login')
        .setTitle('Xác thực User Token');
    
    modal.addComponents(
        new ActionRowBuilder().addComponents(
            new TextInputBuilder()
                .setCustomId('token_input')
                .setLabel('Dán chuỗi Discord Token')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
        )
    );
    return modal;
}

function buildLoginSuccessEmbed(username, userName, userAvatar, isQr = false) {
    const embed = new EmbedBuilder()
        .setColor('#57F287')
        .setTitle(isQr ? '✨ KẾT NỐI MÃ QR THÀNH CÔNG' : '✨ XÁC THỰC TOKEN THÀNH CÔNG')
        .setDescription(
            isQr 
                ? `Đã liên kết tài khoản: **@${username}**`
                : `Xin chào **@${username}**!\nToken đã hợp lệ. Hãy dùng lệnh \`/check\` hoặc \`/nhanquest\` để quản lý nhiệm vụ.`
        );

    if (!isQr && userName && userAvatar) {
        embed.setAuthor({ name: `Xác thực bởi: ${userName}`, iconURL: userAvatar });
        embed.setThumbnail(userAvatar);
    }

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId('btn_start_action')
            .setLabel(isQr ? 'Khởi chạy Dashboard' : 'Khởi động ngay')
            .setEmoji('🚀')
            .setStyle(ButtonStyle.Primary)
    );

    return { embeds: [embed], components: [row] };
}

function buildQrEmbeds() {
    const loadingEmbed = new EmbedBuilder()
        .setColor('#5865F2')
        .setDescription('⏳ Đang kết nối cổng WebSocket Remote Auth...');

    const qrEmbed = new EmbedBuilder()
        .setColor('#5865F2')
        .setTitle('📱 Quét mã QR xác thực')
        .setImage('attachment://qr.png');

    return { loadingEmbed, qrEmbed };
}

async function startQrSession(interaction) {
    const userId = interaction.user.id;
    if (qrSessions.has(userId)) stopQrSession(userId, null, null);

    await interaction.deferReply({ flags: 64 });
    const { loadingEmbed, qrEmbed } = buildQrEmbeds();
    await interaction.editReply({ embeds: [loadingEmbed], files: [], components: [] });

    try {
        const ws = new WebSocket('wss://remote-auth-gateway.discord.gg/?v=2', {
            headers: { 'Origin': 'https://discord.com', 'User-Agent': 'Mozilla/5.0' }
        });

        let session = {
            ws,
            interval: null,
            timeout: setTimeout(() => stopQrSession(userId, interaction, "⏱ Mã QR đã hết hạn!"), 180000)
        };
        qrSessions.set(userId, session);

        ws.on('message', async (data) => {
            try {
                const payload = JSON.parse(data);
                const state = getUserState(userId);

                if (payload.op === 'hello') {
                    session.interval = setInterval(() => {
                        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ op: 'heartbeat' }));
                    }, payload.heartbeat_interval);
                } else if (payload.op === 'nonce_proof') {
                    const hash = crypto.createHash('sha256').update(payload.nonce).digest();
                    ws.send(JSON.stringify({ op: 'nonce_proof', proof: hash.toString('base64url') }));
                } else if (payload.op === 'pending_remote_init') {
                    const qrBuffer = await QRCode.toBuffer(`https://discordapp.com/ra/${payload.fingerprint}`, { margin: 2, scale: 6 });
                    const attachment = new AttachmentBuilder(qrBuffer, { name: 'qr.png' });
                    qrEmbed.setImage('attachment://qr.png');
                    await interaction.editReply({ embeds: [qrEmbed], files: [attachment] });
                } else if (payload.op === 'finish') {
                    userTokens.set(userId, payload.token);
                    saveUserTokenToConfig(userId, payload.token);
                    stopQrSession(userId, null, null);

                    const userRes = await createUserApi(userId).get('/users/@me');
                    state.username = userRes.data.username || userRes.data.global_name || 'N/A';
                    state.avatarUrl = userRes.data.avatar ? `https://cdn.discordapp.com/avatars/${userRes.data.id}/${userRes.data.avatar}.png` : null;

                    const successData = buildLoginSuccessEmbed(state.username, null, null, true);
                    await interaction.editReply({ embeds: successData.embeds, files: [], components: successData.components });
                }
            } catch (e) {}
        });
        ws.on('error', () => interaction.editReply({ content: '❌ Lỗi kết nối cổng QR.', embeds: [] }));
    } catch (e) {
        await interaction.editReply({ content: `❌ Lỗi khởi tạo: ${e.message}` });
    }
}

function stopQrSession(userId, interaction, msg) {
    if (qrSessions.has(userId)) {
        const s = qrSessions.get(userId);
        if (s.interval) clearInterval(s.interval);
        if (s.timeout) clearTimeout(s.timeout);
        if (s.ws.readyState === 1) s.ws.close();
        qrSessions.delete(userId);
    }
    if (interaction && msg) interaction.editReply({ content: msg, embeds: [], files: [], components: [] }).catch(() => {});
}

// Tạo giao diện 2 Select Menu cho đủ 32 Quốc gia
function buildRegionMenuRows(currentRegion) {
    const group1Options = Object.entries(REGIONS_DATA)
        .filter(([_, info]) => info.group === 1)
        .map(([code, info]) => ({
            label: `${code} - ${info.name}`,
            value: code,
            emoji: info.flag,
            default: code === currentRegion
        }));

    const group2Options = Object.entries(REGIONS_DATA)
        .filter(([_, info]) => info.group === 2)
        .map(([code, info]) => ({
            label: `${code} - ${info.name}`,
            value: code,
            emoji: info.flag,
            default: code === currentRegion
        }));

    const row1 = new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
            .setCustomId('select_region_g1')
            .setPlaceholder('🌏 Chọn vùng: Châu Á / Châu Mỹ / Châu Úc')
            .addOptions(group1Options)
    );

    const row2 = new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
            .setCustomId('select_region_g2')
            .setPlaceholder('🇪🇺 Chọn vùng: Châu Âu')
            .addOptions(group2Options)
    );

    return [row1, row2];
}

bot.on('interactionCreate', async (interaction) => {
    const userId = interaction.user.id;
    const state = getUserState(userId);
    const userAvatar = interaction.user.displayAvatarURL({ dynamic: true });
    const userName = interaction.user.username;

    if (interaction.isChatInputCommand()) {
        if (interaction.commandName === 'intro' || interaction.commandName === 'autonhiemvu') {
            await sendIntroMenu(interaction);
        } else if (interaction.commandName === 'help') {
            await sendTokenGuide(interaction);
        } else if (interaction.commandName === 'login') {
            const loginEmbed = new EmbedBuilder()
                .setColor('#5865F2')
                .setAuthor({ name: `Yêu cầu từ: ${userName}`, iconURL: userAvatar })
                .setThumbnail(userAvatar)
                .setTitle('🔑 ĐĂNG NHẬP BẰNG USER TOKEN')
                .setDescription('Vui lòng bấm vào nút bên dưới để mở giao diện nhập Token.');

            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('btn_login_token').setLabel('Nhập Token Ngay').setEmoji('🔑').setStyle(ButtonStyle.Primary)
            );
            await interaction.reply({ embeds: [loginEmbed], components: [row], flags: 64 });
        }

        // LỆNH /SETREGION
        else if (interaction.commandName === 'setregion') {
            const curInfo = REGIONS_DATA[state.region] || REGIONS_DATA.VN;
            const regionEmbed = new EmbedBuilder()
                .setColor('#5865F2')
                .setAuthor({ name: `Cấu hình bởi: ${userName}`, iconURL: userAvatar })
                .setTitle('🌍 TRUNG TÂM CHUYỂN VÙNG CÀY QUEST (32 QUỐC GIA)')
                .setDescription(
                    `Vùng hiện tại của bạn: ${curInfo.flag} **${state.region} - ${curInfo.name}** (Locale: \`${curInfo.locale}\`)\n\n` +
                    `📌 **Quy trình cày Quest chuyển vùng chuẩn xác:**\n` +
                    `1️⃣ Bật **Urban VPN** sang quốc gia muốn cày.\n` +
                    `2️⃣ Mở trình duyệt Web Discord -> F5 tải lại trang để Quest vùng đó xuất hiện.\n` +
                    `3️⃣ Chọn đúng quốc gia ở **2 danh sách bên dưới** để bot đồng bộ Locale.\n` +
                    `4️⃣ Nhập Token mới (qua \`/login\`) rồi bấm \`/nhanquest\` hoặc \`/start\`!`
                )
                .setFooter({ text: 'Hỗ trợ đầy đủ 32 khu vực toàn cầu • Auto Quest Engine' });

            await interaction.reply({
                embeds: [regionEmbed],
                components: buildRegionMenuRows(state.region),
                flags: 64
            });
        }
        
        // LỆNH /CHECK
        else if (interaction.commandName === 'check') {
            const api = createUserApi(userId);
            if (!api) return await sendIntroMenu(interaction);

            await interaction.deferReply({ flags: 64 });
            try {
                const userRes = await api.get('/users/@me');
                const pUsername = userRes.data.username || userRes.data.global_name || 'N/A';

                const res = await api.get('/quests/@me');
                const allQuests = res.data.quests || res.data || [];
                
                let enrolledList = [];
                let notEnrolledList = [];
                let completedList = [];

                for (let x of allQuests) {
                    const configData = x.config;
                    if (!configData) continue;
                    const qName = configData.messages?.quest_name || configData.messages?.questName || x.id;
                    const isCompleted = x.user_status?.completed_at != null;
                    const isEnrolled = x.user_status?.enrolled_at != null;

                    if (isCompleted) {
                        completedList.push(`✅ **${qName}** (Đã hoàn thành)`);
                    } else if (isEnrolled) {
                        enrolledList.push(`📥 **${qName}** (Đã nhận / Enrolled)`);
                    } else {
                        notEnrolledList.push(`📌 **${qName}** (Chưa nhận)`);
                    }
                }

                const curInfo = REGIONS_DATA[state.region] || REGIONS_DATA.VN;
                const checkEmbed = new EmbedBuilder()
                    .setColor('#5865F2')
                    .setAuthor({ name: `Kiểm tra bởi: ${userName}`, iconURL: userAvatar })
                    .setThumbnail(userAvatar)
                    .setTitle(`📊 TRẠNG THÁI NHIỆM VỤ - @${pUsername} (${curInfo.flag} ${state.region})`)
                    .setDescription('Tổng quan trạng thái các Quest hiện có trên tài khoản của bạn:')
                    .addFields(
                        { name: `📥 Đã nhận / Đang làm (${enrolledList.length})`, value: enrolledList.length > 0 ? enrolledList.join('\n') : '_Không có_', inline: false },
                        { name: `📌 Chưa nhận (${notEnrolledList.length})`, value: notEnrolledList.length > 0 ? notEnrolledList.join('\n') : '_Không có_', inline: false },
                        { name: `✅ Đã hoàn tất (${completedList.length})`, value: completedList.length > 0 ? completedList.join('\n') : '_Không có_', inline: false }
                    )
                    .setFooter({ text: 'Dùng lệnh /nhanquest để tự động nhận tất cả các quest chưa nhận!' })
                    .setTimestamp();

                await interaction.editReply({ embeds: [checkEmbed] });
            } catch (e) {
                await interaction.editReply({ content: `❌ Lỗi khi kiểm tra quest: ${e.response?.data?.message || e.message}` });
            }
        }

        // LỆNH /NHANQUEST
        else if (interaction.commandName === 'nhanquest') {
            const api = createUserApi(userId);
            if (!api) return await sendIntroMenu(interaction);

            await interaction.deferReply({ flags: 64 });
            try {
                const userRes = await api.get('/users/@me');
                state.username = userRes.data.username || userRes.data.global_name || 'N/A';
                state.avatarUrl = userRes.data.avatar ? `https://cdn.discordapp.com/avatars/${userRes.data.id}/${userRes.data.avatar}.png` : null;

                const res = await api.get('/quests/@me');
                const allQuests = res.data.quests || res.data || [];
                const now = Date.now();

                let enrolledCount = 0;
                state.quests = [];

                for (let x of allQuests) {
                    const configData = x.config;
                    if (!configData) continue;
                    const isCompleted = x.user_status?.completed_at != null;
                    const isEnrolled = x.user_status?.enrolled_at != null;
                    
                    const expTime = configData.expires_at || configData.expiresAt;
                    const notExpired = !expTime || new Date(expTime).getTime() > now;

                    // Đã fix cú pháp an toàn tránh lỗi Unexpected token '||'
                    const taskConfig = (configData.task_config || configData.task_config_v2 || configData.taskConfig || configData.taskConfigV2) || {};
                    const tasksMap = taskConfig?.tasks || {};
                    
                    let taskName = SUPPORTED_TASK_TYPES.find(t => tasksMap[t] != null);
                    if (!taskName) {
                        const firstKey = Object.keys(tasksMap)[0];
                        if (firstKey) {
                            taskName = firstKey;
                        } else if (taskConfig?.video_id || configData?.video_id || tasksMap["WATCH_VIDEO"]) {
                            taskName = "WATCH_VIDEO";
                        } else {
                            continue;
                        }
                    }

                    if (!isCompleted && notExpired) {
                        if (!isEnrolled) {
                            try {
                                await api.post(`/quests/${x.id}/enroll`, {
                                    location: 11,
                                    is_targeted: false
                                });
                                enrolledCount++;
                            } catch (err) {}
                        }

                        const qName = configData.messages?.quest_name || configData.messages?.questName || x.id;
                        const taskData = tasksMap[taskName] || {};
                        const targetProgress = taskData.target || taskConfig?.duration || 300;
                        const currentProgress = x.user_status?.progress?.[taskName]?.value ?? x.user_status?.progress?.video_progress?.value ?? 0;
                        const rewardOrbs = configData.reward_config?.orbs ?? configData.rewardConfig?.orbs ?? configData.reward ?? 200;
                        
                        state.quests.push({
                            id: x.id,
                            name: qName,
                            taskName: taskName,
                            target: targetProgress,
                            current: Math.floor(currentProgress),
                            percent: Math.min(100, Math.round((currentProgress / targetProgress) * 100)),
                            reward: rewardOrbs,
                            isCompleted: false
                        });
                    }
                }

                state.logs.push(`[${new Date().toLocaleTimeString('vi-VN', { hour12: false })}] 📥 [NhanQuest - ${state.region}] Nhận ${enrolledCount} quest mới & quét ${state.quests.length} nhiệm vụ.`);
                
                const embed = buildDashboardEmbed(state);
                embed.setAuthor({ name: `Thao tác bởi: ${userName}`, iconURL: userAvatar });
                embed.setThumbnail(userAvatar);
                await interaction.editReply({ embeds: [embed], components: [buildDashboardButtons(false)] });
            } catch (e) {
                await interaction.editReply({ content: `❌ Lỗi khi tự động nhận quest: ${e.response?.data?.message || e.message}` });
            }
        } 
        
        // LỆNH /SCANQUEST
        else if (interaction.commandName === 'scanquest') {
            const api = createUserApi(userId);
            if (!api) return await sendIntroMenu(interaction);

            await interaction.deferReply({ flags: 64 });
            try {
                const userRes = await api.get('/users/@me');
                state.username = userRes.data.username || userRes.data.global_name || 'N/A';
                state.avatarUrl = userRes.data.avatar ? `https://cdn.discordapp.com/avatars/${userRes.data.id}/${userRes.data.avatar}.png` : null;

                const res = await api.get('/quests/@me');
                const allQuests = res.data.quests || res.data || [];
                const now = Date.now();

                state.quests = [];
                for (let x of allQuests) {
                    const configData = x.config;
                    if (!configData) continue;
                    const isCompleted = x.user_status?.completed_at != null;
                    
                    const expTime = configData.expires_at || configData.expiresAt;
                    const notExpired = !expTime || new Date(expTime).getTime() > now;

                    const taskConfig = (configData.task_config || configData.task_config_v2 || configData.taskConfig || configData.taskConfigV2) || {};
                    const tasksMap = taskConfig?.tasks || {};
                    
                    let taskName = SUPPORTED_TASK_TYPES.find(t => tasksMap[t] != null);
                    if (!taskName) {
                        const firstKey = Object.keys(tasksMap)[0];
                        if (firstKey) {
                            taskName = firstKey;
                        } else if (taskConfig?.video_id || configData?.video_id || tasksMap["WATCH_VIDEO"]) {
                            taskName = "WATCH_VIDEO";
                        } else {
                            continue;
                        }
                    }

                    if (!isCompleted && notExpired) {
                        const qName = configData.messages?.quest_name || configData.messages?.questName || x.id;
                        const taskData = tasksMap[taskName] || {};
                        const targetProgress = taskData.target || taskConfig?.duration || 300;
                        const currentProgress = x.user_status?.progress?.[taskName]?.value ?? x.user_status?.progress?.video_progress?.value ?? 0;
                        const rewardOrbs = configData.reward_config?.orbs ?? configData.rewardConfig?.orbs ?? configData.reward ?? 200;
                        
                        state.quests.push({
                            id: x.id,
                            name: qName,
                            taskName: taskName,
                            target: targetProgress,
                            current: Math.floor(currentProgress),
                            percent: Math.min(100, Math.round((currentProgress / targetProgress) * 100)),
                            reward: rewardOrbs,
                            isCompleted: false
                        });
                    }
                }

                state.logs.push(`[${new Date().toLocaleTimeString('vi-VN', { hour12: false })}] 🔍 [ScanQuest - ${state.region}] Đã quét thành công ${state.quests.length} nhiệm vụ.`);
                
                const embed = buildDashboardEmbed(state);
                embed.setAuthor({ name: `Thao tác bởi: ${userName}`, iconURL: userAvatar });
                embed.setThumbnail(userAvatar);
                await interaction.editReply({ embeds: [embed], components: [buildDashboardButtons(false)] });
            } catch (e) {
                await interaction.editReply({ content: `❌ Lỗi khi scan quest: ${e.response?.data?.message || e.message}` });
            }
        } 
        
        // LỆNH /STATUS
        else if (interaction.commandName === 'status') {
            const stats = getGlobalStats();

            const statusEmbed = new EmbedBuilder()
                .setColor('#57F287')
                .setAuthor({ name: `Hệ thống bởi: ${userName}`, iconURL: userAvatar })
                .setTitle('📈 THỐNG KÊ TRẠNG THÁI HỆ THỐNG BOT')
                .setDescription(
                    `🤖 **Bot Status:** \`Online & Hoạt động ổn định\`\n` +
                    `👥 **Số người đang cày Quest:** \`${stats.activeUsersCount}\` người\n` +
                    `🏆 **Tổng số người đã cày xong:** \`${stats.completedUsersCount}\` người\n` +
                    `━━━━━━━━━━━━━━━━━━━━━━━━━━━`
                )
                .setFooter({ text: 'Auto Quest Engine • Thống kê thời gian thực' })
                .setTimestamp();

            return await interaction.reply({ embeds: [statusEmbed], flags: 64 });
        } 
        
        else if (interaction.commandName === 'start') {
            const api = createUserApi(userId);
            if (!api) return await sendIntroMenu(interaction);
            
            await interaction.deferReply();
            if (state.isRunning) return await interaction.editReply({ content: "⚠️ Tiến trình đang chạy!" });
            
            const embed = buildDashboardEmbed(state);
            embed.setAuthor({ name: `Tiến trình của: ${userName}`, iconURL: userAvatar });
            embed.setThumbnail(userAvatar);
            
            const msg = await interaction.editReply({ embeds: [embed], components: [buildDashboardButtons(true)] });
            startRunner(api, msg, buildDashboardEmbed, buildDashboardButtons, state, interaction.user);
        }
    } 
    
    // XỬ LÝ CHỌN QUỐC GIA TỪ SELECT MENU (/setregion)
    else if (interaction.isStringSelectMenu()) {
        if (interaction.customId === 'select_region_g1' || interaction.customId === 'select_region_g2') {
            const selectedCode = interaction.values[0];
            state.region = selectedCode;
            const info = REGIONS_DATA[selectedCode] || REGIONS_DATA.VN;

            const updatedEmbed = new EmbedBuilder()
                .setColor('#57F287')
                .setAuthor({ name: `Cấu hình bởi: ${userName}`, iconURL: userAvatar })
                .setTitle(`✅ ĐÃ CHUYỂN VÙNG SANG ${info.flag} ${selectedCode} - ${info.name.toUpperCase()}`)
                .setDescription(
                    `Hệ thống đã đồng bộ ngôn ngữ API sang **\`${info.locale}\`**.\n\n` +
                    `👉 **Bước tiếp theo:**\n` +
                    `1. Đảm bảo **Urban VPN** của bạn đang bật tại **${info.name}**.\n` +
                    `2. Nhập Token mới bằng lệnh \`/login\`.\n` +
                    `3. Dùng lệnh \`/nhanquest\` hoặc \`/start\` để bắt đầu cày Quest vùng **${selectedCode}**!`
                )
                .setFooter({ text: `Vùng đang kích hoạt: ${selectedCode} (${info.locale})` })
                .setTimestamp();

            await interaction.update({
                embeds: [updatedEmbed],
                components: buildRegionMenuRows(selectedCode)
            });
        }
    }

    else if (interaction.type === InteractionType.ModalSubmit && interaction.customId === 'modal_login') {
        await interaction.deferReply({ flags: 64 });
        const inputToken = interaction.fields.getTextInputValue('token_input').trim();
        userTokens.set(userId, inputToken);
        saveUserTokenToConfig(userId, inputToken);

        try {
            const userRes = await createUserApi(userId).get('/users/@me');
            state.username = userRes.data.username || userRes.data.global_name || 'N/A';
            state.avatarUrl = userRes.data.avatar ? `https://cdn.discordapp.com/avatars/${userRes.data.id}/${userRes.data.avatar}.png` : null;
            
            const successData = buildLoginSuccessEmbed(state.username, userName, userAvatar, false);
            await interaction.editReply({ embeds: successData.embeds, components: successData.components });
        } catch (e) {
            userTokens.delete(userId);
            await interaction.editReply({ content: '❌ Token không hợp lệ hoặc đã hết hạn.' });
        }
    } else if (interaction.isButton()) {
        const api = createUserApi(userId);

        if (interaction.customId === 'btn_login_token') {
            const modal = buildTokenModal();
            await interaction.showModal(modal);
        } else if (interaction.customId === 'btn_login_qr') {
            await startQrSession(interaction);
        } else if (interaction.customId === 'btn_token_guide') {
            await sendTokenGuide(interaction);
        } else if (interaction.customId === 'btn_start_quest' || interaction.customId === 'btn_start_action') {
            if (!api) return await sendIntroMenu(interaction);
            
            await interaction.deferReply().catch(() => {});

            if (state.isRunning) {
                return await interaction.editReply({ content: "⚠️ Tiến trình đang chạy rồi!" }).catch(() => {});
            }

            const embed = buildDashboardEmbed(state);
            embed.setAuthor({ name: `Tiến trình của: ${userName}`, iconURL: userAvatar });
            embed.setThumbnail(userAvatar);

            const msg = await interaction.editReply({ 
                embeds: [embed], 
                components: [buildDashboardButtons(true)] 
            }).catch(() => {});

            if (msg) {
                startRunner(api, msg, buildDashboardEmbed, buildDashboardButtons, state, interaction.user);
            }
        } else if (interaction.customId === 'btn_stop') {
            state.isRunning = false;
            state.logs.push(`[${new Date().toLocaleTimeString('vi-VN', { hour12: false })}] ⏹️ Tiến trình đã dừng.`);
            
            const embed = buildDashboardEmbed(state);
            embed.setAuthor({ name: `Thao tác bởi: ${userName}`, iconURL: userAvatar });
            embed.setThumbnail(userAvatar);
            await interaction.update({ embeds: [embed], components: [buildDashboardButtons(false)] });
        } else if (interaction.customId === 'btn_refresh') {
            if (!api) return await sendIntroMenu(interaction);
            try {
                const res = await api.get('/quests/@me');
                const allQuests = res.data.quests || res.data || [];
                const now = Date.now();
                state.quests = [];
                for (let x of allQuests) {
                    const configData = x.config;
                    if (!configData) continue;
                    const isCompleted = x.user_status?.completed_at != null;
                    
                    const expTime = configData.expires_at || configData.expiresAt;
                    const notExpired = !expTime || new Date(expTime).getTime() > now;

                    const taskConfig = (configData.task_config || configData.task_config_v2 || configData.taskConfig || configData.taskConfigV2) || {};
                    const tasksMap = taskConfig?.tasks || {};
                    
                    let taskName = SUPPORTED_TASK_TYPES.find(t => tasksMap[t] != null);
                    if (!taskName) {
                        const firstKey = Object.keys(tasksMap)[0];
                        if (firstKey) {
                            taskName = firstKey;
                        } else if (taskConfig?.video_id || configData?.video_id || tasksMap["WATCH_VIDEO"]) {
                            taskName = "WATCH_VIDEO";
                        } else {
                            continue;
                        }
                    }
                    
                    if (!isCompleted && notExpired) {
                        const qName = configData.messages?.quest_name || configData.messages?.questName || x.id;
                        const taskData = tasksMap[taskName] || {};
                        const targetProgress = taskData.target || taskConfig?.duration || 300;
                        const currentProgress = x.user_status?.progress?.[taskName]?.value ?? x.user_status?.progress?.video_progress?.value ?? 0;
                        const rewardOrbs = configData.reward_config?.orbs ?? configData.rewardConfig?.orbs ?? configData.reward ?? 200;
                        
                        state.quests.push({
                            id: x.id,
                            name: qName,
                            taskName: taskName,
                            target: targetProgress,
                            current: Math.floor(currentProgress),
                            percent: Math.min(100, Math.round((currentProgress / targetProgress) * 100)),
                            reward: rewardOrbs,
                            isCompleted: false
                        });
                    }
                }
            } catch(err) {}

            const embed = buildDashboardEmbed(state);
            embed.setAuthor({ name: `Làm mới bởi: ${userName}`, iconURL: userAvatar });
            embed.setThumbnail(userAvatar);
            await interaction.update({ embeds: [embed], components: [buildDashboardButtons(state.isRunning)] });
        }
    }
});

bot.once('ready', () => console.log(`Bot online: ${bot.user.tag}`));
bot.login(process.env.BOT_TOKEN || config.BOT_TOKEN);