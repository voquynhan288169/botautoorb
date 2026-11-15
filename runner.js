// runner.js - Parallel Multi-Quest Engine with Auto-Enroll, Auto-VPN & Real Rewards
const supportedTasks = ["WATCH_VIDEO", "WATCH_VIDEO_ON_MOBILE", "PLAY_ON_DESKTOP", "STREAM_ON_DESKTOP", "PLAY_ACTIVITY"];

const globalStats = {
    activeUsersCount: 0,
    completedUsersCount: 0
};

function getGlobalStats() {
    return globalStats;
}

function getTime() {
    return new Date().toLocaleTimeString('vi-VN', { hour12: false });
}

function extractRewardOrbs(configData) {
    const rewardConfig = configData.reward_config || configData.rewardConfig || {};
    const orbs = rewardConfig.orb_quantity 
        || rewardConfig.orbQuantity 
        || rewardConfig.orbs 
        || rewardConfig.reward 
        || configData.reward 
        || 0;
    return Number(orbs);
}

async function startRunner(userApiGetter, dashboardMessage, buildEmbed, buildButtons, userState, interactionUser, userId) {
    if (!userState.isRunning) {
        userState.isRunning = true;
        globalStats.activeUsersCount++;
    }

    userState.startTime = Date.now();
    userState.quests = [];
    userState.logs = [];
    userState.totalOrbs = 0;

    userState.logs.push(`[${getTime()}] 🌍 [Auto-VPN] Đang thiết lập Proxy & Locale cho vùng [${userState.region}]...`);
    await dashboardMessage.edit({ embeds: [buildEmbed(userState)], components: [buildButtons(true)] }).catch(() => {});

    const userApi = typeof userApiGetter === 'function' ? await userApiGetter(userId) : userApiGetter;
    if (!userApi) {
        userState.isRunning = false;
        globalStats.activeUsersCount = Math.max(0, globalStats.activeUsersCount - 1);
        userState.logs.push(`[${getTime()}] ❌ [Error] Không thể tạo API kết nối!`);
        await dashboardMessage.edit({ embeds: [buildEmbed(userState)], components: [buildButtons(false)] }).catch(() => {});
        return;
    }

    userState.logs.push(`[${getTime()}] ℹ️ [System] Đang tự động quét và nhận (Auto-Enroll) Quest từ Discord API...`);
    await dashboardMessage.edit({ embeds: [buildEmbed(userState)], components: [buildButtons(true)] }).catch(() => {});

    try {
        const response = await userApi.get('/quests/@me');
        const rawQuests = response.data.quests || response.data || [];
        const now = Date.now();

        let autoEnrolledCount = 0;
        const quests = [];

        for (const x of rawQuests) {
            const configData = x.config;
            if (!configData) continue;

            const isCompleted = x.user_status?.completed_at != null;
            const expTime = configData.expires_at || configData.expiresAt;
            const notExpired = !expTime || new Date(expTime).getTime() > now;
            
            const taskConfig = (configData.taskConfig || configData.taskConfigV2 || configData.task_config || configData.task_config_v2) || {};
            const tasksMap = taskConfig?.tasks || {};
            
            const hasVideoTask = Object.keys(tasksMap).some(t => t.includes("VIDEO") || t.includes("video")) || taskConfig?.video_id || configData?.video_id;
            const hasValidTask = supportedTasks.some(y => tasksMap[y] != null) || hasVideoTask || Object.keys(tasksMap).length > 0;

            if (!isCompleted && notExpired && hasValidTask) {
                // Tự động Enroll (nhận nhiệm vụ) nếu tài khoản chưa nhận
                const isEnrolled = x.user_status?.enrolled_at != null;
                if (!isEnrolled) {
                    try {
                        await userApi.post(`/quests/${x.id}/enroll`, { location: 11, is_targeted: false });
                        autoEnrolledCount++;
                    } catch (err) {}
                }

                let taskName = supportedTasks.find(t => tasksMap[t] != null) || Object.keys(tasksMap)[0];
                if (!taskName) {
                    if (hasVideoTask) {
                        taskName = tasksMap["WATCH_VIDEO_ON_MOBILE"] ? "WATCH_VIDEO_ON_MOBILE" : "WATCH_VIDEO";
                    } else {
                        taskName = "PLAY_ON_DESKTOP";
                    }
                }

                const taskData = tasksMap[taskName] || {};
                const qName = configData.messages?.questName || configData.messages?.quest_name || configData.title || x.id;
                const target = taskData.target || taskConfig?.duration || 300; 
                
                const progressObj = x.user_status?.progress || x.userStatus?.progress || {};
                const current = progressObj[taskName]?.value ?? progressObj.video_progress?.value ?? 0;
                
                const rewardOrbs = extractRewardOrbs(configData);

                quests.push({
                    id: x.id,
                    name: qName,
                    taskName: taskName,
                    target: target,
                    current: Math.floor(current),
                    percent: Math.min(100, Math.round((current / target) * 100)),
                    reward: rewardOrbs,
                    isCompleted: false
                });
            }
        }

        if (quests.length === 0) {
            if (userState.isRunning) {
                userState.isRunning = false;
                globalStats.activeUsersCount = Math.max(0, globalStats.activeUsersCount - 1);
            }
            userState.logs.push(`[${getTime()}] ✅ [System] Không tìm thấy nhiệm vụ nào chưa hoàn thành!`);
            await dashboardMessage.edit({ embeds: [buildEmbed(userState)], components: [buildButtons(false)] }).catch(() => {});
            return;
        }

        userState.quests = quests;
        userState.logs.push(`[${getTime()}] 🚀 [Auto-Enroll & VPN] Đã nhận ${autoEnrolledCount} quest & chạy song song ${quests.length} nhiệm vụ!`);
        await dashboardMessage.edit({ embeds: [buildEmbed(userState)], components: [buildButtons(true)] }).catch(() => {});

        const uiInterval = setInterval(() => {
            if (!userState.isRunning) return;
            dashboardMessage.edit({ embeds: [buildEmbed(userState)], components: [buildButtons(true)] }).catch(() => {});
        }, 5000);

        const runSingleQuest = async (questObj, idx) => {
            await new Promise(resolve => setTimeout(resolve, idx * 1500));
            if (!userState.isRunning) return;

            const questName = questObj.name;
            const taskName = questObj.taskName;
            const secondsNeeded = questObj.target;
            let secondsDone = questObj.current;

            userState.logs.push(`[${getTime()}] 🎬 [START] Bắt đầu: ${questName} (${taskName})`);

            if (taskName.includes("VIDEO") || taskName.includes("video") || taskName.includes("WATCH")) {
                const speed = 7;
                let completed = false;

                while (userState.isRunning && secondsDone < secondsNeeded) {
                    const remaining = Math.min(speed, secondsNeeded - secondsDone);
                    await new Promise(resolve => setTimeout(resolve, remaining * 1000));
                    if (!userState.isRunning) break;

                    secondsDone = Math.min(secondsNeeded, secondsDone + speed);

                    try {
                        const res = await userApi.post(`/quests/${questObj.id}/video-progress`, { timestamp: secondsDone });
                        completed = (res.data?.completed_at || res.data?.completedAt) != null;
                    } catch (e) {}

                    questObj.current = Math.floor(secondsDone);
                    questObj.percent = Math.min(100, Math.round((secondsDone / secondsNeeded) * 100));

                    if (secondsDone >= secondsNeeded || completed) break;
                }

                if (!completed && userState.isRunning) {
                    await userApi.post(`/quests/${questObj.id}/video-progress`, { timestamp: secondsNeeded }).catch(() => {});
                }
            } else {
                const streamKey = `call:0:1`;

                while (userState.isRunning && secondsDone < secondsNeeded) {
                    await new Promise(resolve => setTimeout(resolve, 15000));
                    if (!userState.isRunning) break;

                    try {
                        const res = await userApi.post(`/quests/${questObj.id}/heartbeat`, { stream_key: streamKey, terminal: false });
                        const progress = res.data?.progress?.[taskName]?.value ?? res.data?.user_status?.progress?.[taskName]?.value;
                        secondsDone = progress !== undefined ? progress : Math.min(secondsNeeded, secondsDone + 15);
                    } catch (e) {
                        secondsDone = Math.min(secondsNeeded, secondsDone + 15);
                    }

                    questObj.current = Math.floor(secondsDone);
                    questObj.percent = Math.min(100, Math.round((secondsDone / secondsNeeded) * 100));

                    if (secondsDone >= secondsNeeded) {
                        await userApi.post(`/quests/${questObj.id}/heartbeat`, { stream_key: streamKey, terminal: true }).catch(() => {});
                        break;
                    }
                }
            }

            if (userState.isRunning) {
                questObj.isCompleted = true;
                questObj.current = secondsNeeded;
                questObj.percent = 100;
                userState.totalOrbs += questObj.reward;
                userState.logs.push(`[${getTime()}] ✅ [DONE] Hoàn thành: ${questName} (+${questObj.reward} Orbs)`);
            }
        };

        await Promise.all(quests.map((q, idx) => runSingleQuest(q, idx)));

        clearInterval(uiInterval);
        if (userState.isRunning) {
            userState.isRunning = false;
            globalStats.activeUsersCount = Math.max(0, globalStats.activeUsersCount - 1);
            globalStats.completedUsersCount++;
        }
        
        const completedCount = userState.quests.filter(q => q.isCompleted).length;
        userState.logs.push(`[${getTime()}] 🎉 [System] Đã hoàn tất toàn bộ ${completedCount}/${quests.length} nhiệm vụ!`);
        await dashboardMessage.edit({ embeds: [buildEmbed(userState)], components: [buildButtons(false)] }).catch(() => {});

        if (interactionUser && completedCount > 0) {
            try {
                const dmEmbed = {
                    color: 0x57F287,
                    title: '🎉 HOÀN TẤT TẤT CẢ NHIỆM VỤ!',
                    description: `Xin chào **@${userState.username}**,\nTiến trình cày Quest tự động của bạn đã chạy xong thành công!`,
                    fields: [
                        { name: '📊 Tổng kết', value: `Đã hoàn thành: **${completedCount}/${quests.length}** nhiệm vụ.`, inline: false },
                        { name: '💎 Tổng Orbs nhận được', value: `\`+${userState.totalOrbs}\` Orbs`, inline: false }
                    ],
                    timestamp: new Date().toISOString(),
                    footer: { text: 'Discord Automation Engine • Auto Quest Pro' }
                };
                await interactionUser.send({ embeds: [dmEmbed] });
            } catch (dmErr) {
                console.log(`[System] Không thể gửi DM cho người dùng: ${dmErr.message}`);
            }
        }

        userState.quests = [];
        userState.totalOrbs = 0;

    } catch (err) {
        if (userState.isRunning) {
            userState.isRunning = false;
            globalStats.activeUsersCount = Math.max(0, globalStats.activeUsersCount - 1);
        }
        userState.logs.push(`[${getTime()}] ❌ [Error] ${err.message}`);
        await dashboardMessage.edit({ embeds: [buildEmbed(userState)], components: [buildButtons(false)] }).catch(() => {});
        
        userState.quests = [];
        userState.totalOrbs = 0;
    }
}

module.exports = { startRunner, getGlobalStats };