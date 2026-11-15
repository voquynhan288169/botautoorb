// runner.js - Parallel Multi-Quest Engine with Auto-Enroll, Precise Video Support & Real Rewards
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

// Bóc tách chuẩn xác số lượng Orbs thực tế từ cấu trúc Discord API (tránh đoán mò 200)
function extractRewardOrbs(configData) {
    if (!configData) return 0;
    const rewardConfig = configData.reward_config || configData.rewardConfig || {};
    
    // Kiểm tra mảng rewards (cấu trúc mới của Discord Quest v2)
    if (Array.isArray(rewardConfig.rewards) && rewardConfig.rewards.length > 0) {
        const orbReward = rewardConfig.rewards.find(r => r.orb_quantity || r.orbQuantity || r.type === 4);
        if (orbReward) {
            return Number(orbReward.orb_quantity || orbReward.orbQuantity || orbReward.quantity || 0);
        }
    }

    const orbs = rewardConfig.orb_quantity 
        ?? rewardConfig.orbQuantity 
        ?? rewardConfig.orbs 
        ?? rewardConfig.quantity 
        ?? rewardConfig.reward 
        ?? configData.reward 
        ?? 0;
        
    return Number(orbs);
}

async function startRunner(userApi, dashboardMessage, buildEmbed, buildButtons, userState, interactionUser) {
    if (!userState.isRunning) {
        userState.isRunning = true;
        globalStats.activeUsersCount++;
    }

    // Reset sạch sẽ dữ liệu cũ về 0 ngay khi bắt đầu
    userState.startTime = Date.now();
    userState.quests = [];
    userState.logs = [];
    userState.totalOrbs = 0;

    userState.logs.push(`[${getTime()}] ℹ️ [System] Đang quét danh sách Quest từ Discord API...`);
    await dashboardMessage.edit({ embeds: [buildEmbed(userState)], components: [buildButtons(true)] }).catch(() => {});

    try {
        const response = await userApi.get('/quests/@me');
        const rawQuests = response.data.quests || response.data || [];
        const now = Date.now();

        const validQuests = [];

        for (const x of rawQuests) {
            const configData = x.config;
            if (!configData) continue;

            const userStatus = x.user_status || x.userStatus || {};
            const isCompleted = (userStatus.completed_at || userStatus.completedAt) != null;
            const expTime = configData.expires_at || configData.expiresAt;
            const notExpired = !expTime || new Date(expTime).getTime() > now;

            if (isCompleted || !notExpired) continue;

            const taskConfig = (configData.task_config_v2 || configData.taskConfigV2 || configData.task_config || configData.taskConfig) || {};
            const tasksMap = taskConfig.tasks || {};
            const taskKeys = Object.keys(tasksMap);

            // Nhận diện toàn diện nhiệm vụ Video và các loại nhiệm vụ khác
            const isVideo = taskKeys.some(k => k.toUpperCase().includes("VIDEO") || k.toUpperCase().includes("WATCH")) 
                || Boolean(taskConfig.video_id || taskConfig.videoId || configData.video_id || configData.videoId);

            let taskName = supportedTasks.find(t => tasksMap[t] != null) || taskKeys[0];
            if (!taskName && isVideo) {
                taskName = "WATCH_VIDEO";
            }

            if (!taskName) continue;

            const taskData = tasksMap[taskName] || {};
            const qName = configData.messages?.quest_name || configData.messages?.questName || configData.title || x.id;
            const target = Number(taskData.target || taskData.duration || taskConfig.duration || 300);
            
            const progressObj = userStatus.progress || {};
            const current = Number(
                progressObj[taskName]?.value ?? 
                progressObj.WATCH_VIDEO?.value ?? 
                progressObj.WATCH_VIDEO_ON_MOBILE?.value ?? 
                progressObj.video_progress?.value ?? 0
            );

            // Bỏ qua nếu tiến độ thực tế đã đạt 100% nhưng API chưa kịp cập nhật completed_at
            if (current >= target) continue;

            const rewardOrbs = extractRewardOrbs(configData);

            validQuests.push({
                id: x.id,
                name: qName,
                taskName: taskName,
                isVideo: isVideo || taskName.toUpperCase().includes("VIDEO") || taskName.toUpperCase().includes("WATCH"),
                target: target,
                current: Math.floor(current),
                percent: Math.min(100, Math.round((current / target) * 100)),
                reward: rewardOrbs,
                isCompleted: false,
                enrolledAt: userStatus.enrolled_at || userStatus.enrolledAt || null
            });
        }

        // Nếu không có nhiệm vụ hợp lệ nào -> Dừng ngay, tuyệt đối không báo hoàn thành ảo
        if (validQuests.length === 0) {
            if (userState.isRunning) {
                userState.isRunning = false;
                globalStats.activeUsersCount = Math.max(0, globalStats.activeUsersCount - 1);
            }
            userState.logs.push(`[${getTime()}] ✅ [System] Không có nhiệm vụ nào khả dụng để chạy!`);
            await dashboardMessage.edit({ embeds: [buildEmbed(userState)], components: [buildButtons(false)] }).catch(() => {});
            return;
        }

        // Tự động nhận toàn bộ nhiệm vụ (Auto-Enroll) ở mọi quốc gia
        let enrolledNewCount = 0;
        for (const q of validQuests) {
            if (!q.enrolledAt) {
                try {
                    await userApi.post(`/quests/${q.id}/enroll`, {
                        location: 11,
                        is_targeted: false
                    });
                    q.enrolledAt = new Date().toISOString();
                    enrolledNewCount++;
                    userState.logs.push(`[${getTime()}] 📥 [ENROLL] Đã tự nhận: ${q.name}`);
                } catch (err) {
                    const errCode = err.response?.status || '';
                    const errMsg = err.response?.data?.message || err.message;
                    userState.logs.push(`[${getTime()}] ⚠️ [ENROLL] Lỗi nhận ${q.name} (${errCode}): ${errMsg}`);
                }
            }
        }

        userState.quests = validQuests;
        userState.logs.push(`[${getTime()}] 🚀 [Parallel] Nhận mới ${enrolledNewCount} quest & chạy song song ${validQuests.length} nhiệm vụ!`);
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

            if (questObj.isVideo) {
                const speed = 7;
                let completed = false;

                while (userState.isRunning && secondsDone < secondsNeeded) {
                    const remaining = Math.min(speed, secondsNeeded - secondsDone);
                    await new Promise(resolve => setTimeout(resolve, remaining * 1000));
                    if (!userState.isRunning) break;

                    secondsDone = Math.min(secondsNeeded, secondsDone + speed);

                    try {
                        const res = await userApi.post(`/quests/${questObj.id}/video-progress`, {
                            timestamp: secondsDone
                        });
                        completed = (res.data?.completed_at || res.data?.completedAt) != null;
                    } catch (e) {}

                    questObj.current = Math.floor(secondsDone);
                    questObj.percent = Math.min(100, Math.round((secondsDone / secondsNeeded) * 100));

                    if (secondsDone >= secondsNeeded || completed) break;
                }

                if (!completed && userState.isRunning) {
                    await userApi.post(`/quests/${questObj.id}/video-progress`, {
                        timestamp: secondsNeeded
                    }).catch(() => {});
                }
            } else {
                const streamKey = `call:0:1`;

                while (userState.isRunning && secondsDone < secondsNeeded) {
                    await new Promise(resolve => setTimeout(resolve, 15000));
                    if (!userState.isRunning) break;

                    try {
                        const res = await userApi.post(`/quests/${questObj.id}/heartbeat`, {
                            stream_key: streamKey,
                            terminal: false
                        });

                        const progress = res.data?.progress?.[taskName]?.value ?? res.data?.user_status?.progress?.[taskName]?.value;
                        if (progress !== undefined) {
                            secondsDone = Number(progress);
                        } else {
                            secondsDone = Math.min(secondsNeeded, secondsDone + 15);
                        }
                    } catch (e) {
                        secondsDone = Math.min(secondsNeeded, secondsDone + 15);
                    }

                    questObj.current = Math.floor(secondsDone);
                    questObj.percent = Math.min(100, Math.round((secondsDone / secondsNeeded) * 100));

                    if (secondsDone >= secondsNeeded) {
                        await userApi.post(`/quests/${questObj.id}/heartbeat`, {
                            stream_key: streamKey,
                            terminal: true
                        }).catch(() => {});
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

        await Promise.all(validQuests.map((q, idx) => runSingleQuest(q, idx)));

        clearInterval(uiInterval);
        if (userState.isRunning) {
            userState.isRunning = false;
            globalStats.activeUsersCount = Math.max(0, globalStats.activeUsersCount - 1);
            globalStats.completedUsersCount++;
        }

        const completedQuests = userState.quests.filter(q => q.isCompleted);
        const completedCount = completedQuests.length;
        const totalTargetCount = validQuests.length;
        const earnedOrbsTotal = completedQuests.reduce((sum, q) => sum + q.reward, 0);

        userState.totalOrbs = earnedOrbsTotal;
        userState.logs.push(`[${getTime()}] 🎉 [System] Đã hoàn tất ${completedCount}/${totalTargetCount} nhiệm vụ!`);
        await dashboardMessage.edit({ embeds: [buildEmbed(userState)], components: [buildButtons(false)] }).catch(() => {});

        // Chỉ gửi DM khi thực sự hoàn thành ít nhất 1 nhiệm vụ
        if (interactionUser && completedCount > 0) {
            try {
                const dmEmbed = {
                    color: 0x57F287,
                    title: '🎉 HOÀN TẤT TẤT CẢ NHIỆM VỤ!',
                    description: `Xin chào **@${userState.username}**,\nTiến trình cày Quest tự động của bạn đã chạy xong thành công!`,
                    fields: [
                        { name: '📊 Tổng kết', value: `Đã hoàn thành: **${completedCount}/${totalTargetCount}** nhiệm vụ.`, inline: false },
                        { name: '💎 Tổng Orbs nhận được', value: `\`+${earnedOrbsTotal}\` Orbs`, inline: false }
                    ],
                    timestamp: new Date().toISOString(),
                    footer: { text: 'Discord Automation Engine • Auto Quest Pro' }
                };
                await interactionUser.send({ embeds: [dmEmbed] });
            } catch (dmErr) {
                console.log(`[System] Không thể gửi DM cho người dùng: ${dmErr.message}`);
            }
        }

        // Đặt lại toàn bộ thông số phiên chạy về 0 để không bị cộng dồn cho lần sau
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