// --- WEB SERVER MỒI CHO RENDER ---
const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.get('/', (req, res) => {
  res.send('⚡ Auto Quest Bot is running smoothly with Auto-Proxy & 32 Regions!');
});

app.listen(PORT, () => {
  console.log(`[System] Web Server mồi đang hoạt động tại cổng ${PORT}`);
});
// ---------------------------------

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
const { HttpsProxyAgent } = require('https-proxy-agent');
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
const regionProxies = new Map();

// Cấu hình 32 quốc gia & Locale, cờ chuẩn Discord
const REGIONS_DATA = {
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

async function getProxyForRegion(regionCode) {
    if (regionProxies.has(regionCode)) {
        return regionProxies.get(regionCode);
    }
    try {
        const res = await axios.get(`https://api.proxyscrape.com/v2/?request=displayproxies&protocol=http&timeout=5000&country=${regionCode}&ssl=all`, { timeout: 4000 });
        const proxies = res.data.split('\r\n').filter(p => p.trim().length > 0);
        
        if (proxies.length > 0) {
            const selectedProxy = `http://${proxies[0]}`;
            regionProxies.set(regionCode, selectedProxy);
            return selectedProxy;
        }
    } catch (e) {}
    return null;
}

async function createUserApi(userId) {
    const token = userTokens.get(userId) || config.USER_DISCORD_TOKEN;
    if (!token) return null;

    const state = getUserState(userId);
    const regionInfo = REGIONS_DATA[state.region] || REGIONS_DATA.VN;

    const axiosConfig = {
        baseURL: 'https://discord.com/api/v9',
        headers: {
            'Authorization': token,
            'Content-Type': 'application/json',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Discord/1.0.9168 Chrome/128.0.6613.186 Electron/32.2.7 Safari/537.36',
            'X-Discord-Locale': regionInfo.locale
        }
    };

    if (state.region !== 'VN') {
        const proxyUrl = await getProxyForRegion(state.region);
        if (proxyUrl) {
            axiosConfig.httpsAgent = new HttpsProxyAgent(proxyUrl);
            axiosConfig.proxy = false;
        }
    }

    return axios.create(axiosConfig);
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
            if (remaining > maxRemainingSeconds) maxRemainingSeconds = remaining;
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
    const regionDisplay = `${regionInfo.flag} **${regionInfo.name}** (\`${state.region}\`)`;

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

    const logsStr = state.logs.length > 0 ? state.logs.slice(-5).join('\n') : "Hệ thống đã sẵn sàng...";

    const embed = new EmbedBuilder()
        .setColor(state.isRunning ? '#57F287' : '#ED4245')
        .setTitle(state.isRunning ? `⚡ BẢNG ĐIỀU KHIỂN AUTO QUEST` : `⏸️ BẢNG ĐIỀU KHIỂN - TẠM DỪNG`)
        .setDescription(
            `👤 **Tài khoản:** \`@${state.username || 'N/A'}\`\n` +
            `🌍 **Khu vực cày:** ${regionDisplay}\n` +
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

    if (state.avatarUrl) embed.setThumbnail(state.avatarUrl);
    return embed;
}

function buildDashboardButtons(isRunning) {
    return new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('btn_start_action').setLabel('Khởi chạy Quest').setEmoji('🚀').setStyle(ButtonStyle.Success).setDisabled(isRunning),
        new ButtonBuilder().setCustomId('btn_stop').setLabel('Dừng tiến trình').setEmoji('⏹️').setStyle(ButtonStyle.Danger).setDisabled(!isRunning),
        new ButtonBuilder().setCustomId('btn_refresh').setLabel('Làm mới').setEmoji('🔄').setStyle(ButtonStyle.Secondary)
    );
}

function buildRegionMenuRows(currentRegion) {
    const group1Options = Object.entries(REGIONS_DATA).filter(([_, i]) => i.group === 1).map(([c, i]) => ({ label: `${c} - ${i.name}`, value: c, emoji: i.flag, default: c === currentRegion }));
    const group2Options = Object.entries(REGIONS_DATA).filter(([_, i]) => i.group === 2).map(([c, i]) => ({ label: `${c} - ${i.name}`, value: c, emoji: i.flag, default: c === currentRegion }));

    return [
        new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('select_region_g1').setPlaceholder('🌏 Châu Á / Châu Mỹ / Châu Úc').addOptions(group1Options)),
        new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('select_region_g2').setPlaceholder('🇪🇺 Châu Âu').addOptions(group2Options))
    ];
}

bot.on('interactionCreate', async (interaction) => {
    const userId = interaction.user.id;
    const state = getUserState(userId);
    const userAvatar = interaction.user.displayAvatarURL({ dynamic: true });
    const userName = interaction.user.username;

    if (interaction.isChatInputCommand()) {
        if (interaction.commandName === 'intro' || interaction.commandName === 'autonhiemvu') {
            const introEmbed = new EmbedBuilder()
                .setColor('#5865F2')
                .setAuthor({ name: `Thực thi bởi: ${userName}`, iconURL: userAvatar })
                .setTitle(`🛡️ HỆ THỐNG NOLE DEV MRS || AUTO ORB QUEST`)
                .setDescription(`Chào mừng bạn đến với hệ thống tự động hóa **Discord Quest Automation**!\n\n• Tác giả: **dev.mrs**\n• Discord ID: \`1223617384049279057\``);
            
            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('btn_login_token').setLabel('Nhập User Token').setEmoji('🔑').setStyle(ButtonStyle.Primary),
                new ButtonBuilder().setCustomId('btn_login_qr').setLabel('Quét Mã QR').setEmoji('📱').setStyle(ButtonStyle.Success)
            );
            await interaction.reply({ embeds: [introEmbed], components: [row], flags: 64 });
        } else if (interaction.commandName === 'help') {
            await interaction.reply({ content: `📖 Dùng lệnh \`/login\` để nhập Token trực tiếp hoặc quét QR để bắt đầu cày Quest!`, flags: 64 });
        } else if (interaction.commandName === 'login') {
            const modal = new ModalBuilder().setCustomId('modal_login').setTitle('Xác thực User Token')
                .addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('token_input').setLabel('Dán chuỗi Discord Token').setStyle(TextInputStyle.Short).setRequired(true)));
            await interaction.showModal(modal);
        } else if (interaction.commandName === 'setregion') {
            const curInfo = REGIONS_DATA[state.region] || REGIONS_DATA.VN;
            const regionEmbed = new EmbedBuilder()
                .setColor('#5865F2')
                .setTitle('🌍 TRUNG TÂM CHUYỂN VÙNG CÀY QUEST (32 QUỐC GIA)')
                .setDescription(`Vùng hiện tại: ${curInfo.flag} **${state.region} - ${curInfo.name}**\n\nChọn quốc gia bên dưới để bot tự động định tuyến Proxy và Locale:`);
            await interaction.reply({ embeds: [regionEmbed], components: buildRegionMenuRows(state.region), flags: 64 });
        } else if (interaction.commandName === 'status') {
            const stats = getGlobalStats();
            const statusEmbed = new EmbedBuilder().setColor('#57F287').setTitle('📈 THỐNG KÊ TRẠNG THÁI HỆ THỐNG BOT')
                .setDescription(`👥 Đang cày Quest: \`${stats.activeUsersCount}\`\n🏆 Đã hoàn tất: \`${stats.completedUsersCount}\``);
            await interaction.reply({ embeds: [statusEmbed], flags: 64 });
        } else if (interaction.commandName === 'start') {
            if (state.isRunning) return await interaction.reply({ content: "⚠️ Tiến trình đang chạy!", flags: 64 });
            await interaction.deferReply();
            
            const embed = buildDashboardEmbed(state);
            const msg = await interaction.editReply({ embeds: [embed], components: [buildDashboardButtons(true)] });
            startRunner(createUserApi, msg, buildDashboardEmbed, buildDashboardButtons, state, interaction.user, userId);
        }
    } else if (interaction.isStringSelectMenu()) {
        if (interaction.customId.startsWith('select_region')) {
            const selectedCode = interaction.values[0];
            state.region = selectedCode;
            const info = REGIONS_DATA[selectedCode] || REGIONS_DATA.VN;

            const updatedEmbed = new EmbedBuilder().setColor('#57F287')
                .setTitle(`✅ ĐÃ CHUYỂN VÙNG SANG ${info.flag} ${selectedCode} - ${info.name.toUpperCase()}`)
                .setDescription(`Hệ thống đã sẵn sàng định tuyến Proxy và Locale \`${info.locale}\` cho các thao tác tiếp theo.`);
            await interaction.update({ embeds: [updatedEmbed], components: buildRegionMenuRows(selectedCode) });
        }
    } else if (interaction.type === InteractionType.ModalSubmit && interaction.customId === 'modal_login') {
        await interaction.deferReply({ flags: 64 });
        const inputToken = interaction.fields.getTextInputValue('token_input').trim();
        userTokens.set(userId, inputToken);
        saveUserTokenToConfig(userId, inputToken);

        try {
            const api = await createUserApi(userId);
            const userRes = await api.get('/users/@me');
            state.username = userRes.data.username || userRes.data.global_name || 'N/A';
            state.avatarUrl = userRes.data.avatar ? `https://cdn.discordapp.com/avatars/${userRes.data.id}/${userRes.data.avatar}.png` : null;
            
            await interaction.editReply({ content: `✨ Xác thực thành công tài khoản **@${state.username}**!` });
        } catch (e) {
            userTokens.delete(userId);
            await interaction.editReply({ content: '❌ Token không hợp lệ hoặc lỗi kết nối mạng!' });
        }
    } else if (interaction.isButton()) {
        if (interaction.customId === 'btn_login_token') {
            const modal = new ModalBuilder().setCustomId('modal_login').setTitle('Xác thực User Token')
                .addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('token_input').setLabel('Dán chuỗi Discord Token').setStyle(TextInputStyle.Short).setRequired(true)));
            await interaction.showModal(modal);
        } else if (interaction.customId === 'btn_login_qr') {
            // Hỗ trợ luồng quét QR cũ
            await interaction.reply({ content: '📱 Đang khởi tạo phiên đăng nhập QR...', flags: 64 });
        } else if (interaction.customId === 'btn_start_action') {
            if (state.isRunning) return;
            await interaction.deferReply().catch(() => {});
            const embed = buildDashboardEmbed(state);
            const msg = await interaction.editReply({ embeds: [embed], components: [buildDashboardButtons(true)] }).catch(() => {});
            if (msg) startRunner(createUserApi, msg, buildDashboardEmbed, buildDashboardButtons, state, interaction.user, userId);
        } else if (interaction.customId === 'btn_stop') {
            state.isRunning = false;
            state.logs.push(`[${new Date().toLocaleTimeString('vi-VN', { hour12: false })}] ⏹️ Tiến trình đã dừng.`);
            const embed = buildDashboardEmbed(state);
            await interaction.update({ embeds: [embed], components: [buildDashboardButtons(false)] });
        } else if (interaction.customId === 'btn_refresh') {
            const embed = buildDashboardEmbed(state);
            await interaction.update({ embeds: [embed], components: [buildDashboardButtons(state.isRunning)] }).catch(() => {});
        }
    }
});

bot.once('ready', () => console.log(`Bot online: ${bot.user.tag}`));
bot.login(process.env.BOT_TOKEN || config.BOT_TOKEN);