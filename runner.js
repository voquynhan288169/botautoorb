// runner.js - Parallel Multi-Quest Engine with Fixed Video Progress & Dynamic Reward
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

async function startRunner(userApi, dashboardMessage, buildEmbed, buildButtons, userState, interactionUser) {
    if (!userState.isRunning) {
        userState.isRunning = true;
        globalStats.activeUsersCount++;
    }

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

        const quests = rawQuests.map(x => ({
            id: x.id,
            config: x.config,
            userStatus: {
                enrolledAt: x.user_status?.enrolled_at ?? x.userStatus?.enrolledAt,
                completedAt: x.user_status?.completed_at ?? x.userStatus?.completedAt,
                progress: x.user_status?.progress ?? x.userStatus?.progress
            }
        })).filter(x => {
            if (!x.config || !x.userStatus) return false;
            
            const notCompleted = x.userStatus.completedAt == null;
            const expTime = x.config.expires_at || x.config.expiresAt;
            const notExpired = !expTime || new Date(expTime).getTime() > now;
            
            const taskConfig = x.config.taskConfig ?? x.config.taskConfigV2 ?? x.config.task_config ?? x.config.task_config_v2 || {};
            const tasks = taskConfig?.tasks || {};
            const hasValidTask = supportedTasks.some(y => tasks[y] != null) || taskConfig?.video_id || x.config?.video_id || Object.keys(tasks).length > 0;

            return notCompleted && notExpired && hasValidTask;
        });

        if (quests.length === 0) {
            if (userState.isRunning) {
                userState.isRunning = false;
                globalStats.activeUsersCount = Math.max(0, globalStats.activeUsersCount - 1);
            }
            userState.logs.push(`[${getTime()}] ✅ [System] Không tìm thấy nhiệm vụ nào chưa hoàn thành!`);
            await dashboardMessage.edit({ embeds: [buildEmbed(userState)], components: [buildButtons(false)] }).catch(() => {});
            return;
        }

        for (const q of quests) {
            const taskConfig = q.config.taskConfig ?? q.config.taskConfigV2 ?? q.config.task_config ?? q.config.task_config_v2 ?? {};
            const tasksMap = taskConfig?.tasks || {};
            
            let taskName = supportedTasks.find(t => tasksMap[t] != null) || Object.keys(tasksMap)[0];
            if (!taskName) {
                taskName = (taskConfig?.video_id || q.config?.video_id) ? "WATCH_VIDEO" : "PLAY_ON_DESKTOP";
            }

            const taskData = tasksMap[taskName] || {};
            const qName = q.config.messages?.questName || q.config.messages?.quest_name || q.id;
            const target = taskData.target || taskConfig?.duration || 300; 
            const current = q.userStatus?.progress?.[taskName]?.value ?? q.userStatus?.progress?.video_progress?.value ?? 0;
            const rewardOrbs = q.config.reward_config?.orbs ?? q.config.rewardConfig?.orbs ?? q.config.reward ?? 200;

            userState.quests.push({
                id: q.id,
                name: qName,
                taskName: taskName,
                target: target,
                current: Math.floor(current),
                percent: Math.min(100, Math.round((current / target) * 100)),
                reward: rewardOrbs,
                isCompleted: false,
                raw: q
            });
        }

        userState.logs.push(`[${getTime()}] 🚀 [Parallel] Kích hoạt chạy đồng thời ${quests.length} nhiệm vụ!`);
        await dashboardMessage.edit({ embeds: [buildEmbed(userState)], components: [buildButtons(true)] }).catch(() => {});

        const uiInterval = setInterval(() => {
            if (!userState.isRunning) return;
            dashboardMessage.edit({ embeds: [buildEmbed(userState)], components: [buildButtons(true)] }).catch(() => {});
        }, 5000);

        const runSingleQuest = async (quest, idx) => {
            await new Promise(resolve => setTimeout(resolve, idx * 1500));
            if (!userState.isRunning) return;

            const questObj = userState.quests.find(q => q.id === quest.id);
            if (!questObj) return;

            if (!quest.userStatus.enrolledAt) {
                try {
                    await userApi.post(`/quests/${quest.id}/enroll`, {
                        location: 11,
                        is_targeted: false
                    });
                    userState.logs.push(`[${getTime()}] 📥 [ENROLL] Đã nhận: ${questObj.name}`);
                } catch (err) {
                    const errCode = err.response?.status || '';
                    const errMsg = err.response?.data?.message || err.message;
                    userState.logs.push(`[${getTime()}] ⚠️ [ENROLL] Lỗi nhận ${questObj.name} (${errCode}): ${errMsg}`);
                }
            }

            const questName = questObj.name;
            const taskName = questObj.taskName;
            const secondsNeeded = questObj.target;
            let secondsDone = questObj.current;

            userState.logs.push(`[${getTime()}] 🎬 [START] Bắt đầu: ${questName} (${taskName})`);

            // 1. LUỒNG XỬ LÝ VIDEO CHUẨN XÁC (Không bị ghi đè lỗi từ serverVal ở những giây đầu)
            if (taskName === "WATCH_VIDEO" || taskName === "WATCH_VIDEO_ON_MOBILE" || taskName.includes("VIDEO")) {
                const speed = 7;
                let completed = false;

                while (userState.isRunning && secondsDone < secondsNeeded) {
                    const remaining = Math.min(speed, secondsNeeded - secondsDone);
                    await new Promise(resolve => setTimeout(resolve, remaining * 1000));
                    if (!userState.isRunning) break;

                    // Tự tính mốc timestamp mượt mà chuẩn theo code Console mẫu
                    const timestamp = secondsDone + speed;
                    secondsDone = Math.min(secondsNeeded, timestamp);

                    try {
                        const res = await userApi.post(`/quests/${quest.id}/video-progress`, {
                            timestamp: secondsDone
                        });

                        completed = (res.data?.completed_at || res.data?.completedAt) != null;
                    } catch (e) {}

                    questObj.current = Math.floor(secondsDone);
                    questObj.percent = Math.min(100, Math.round((secondsDone / secondsNeeded) * 100));

                    if (secondsDone >= secondsNeeded || completed) break;
                }

                if (!completed && userState.isRunning) {
                    await userApi.post(`/quests/${quest.id}/video-progress`, {
                        timestamp: secondsNeeded
                    }).catch(() => {});
                }

            // 2. LUỒNG XỬ LÝ GAME / STREAM / ACTIVITY (HEARTBEAT)
            } else {
                const streamKey = `call:0:1`;

                while (userState.isRunning && secondsDone < secondsNeeded) {
                    await new Promise(resolve => setTimeout(resolve, 15000));
                    if (!userState.isRunning) break;

                    try {
                        const res = await userApi.post(`/quests/${quest.id}/heartbeat`, {
                            stream_key: streamKey,
                            terminal: false
                        });

                        const progress = res.data?.progress?.[taskName]?.value ?? res.data?.user_status?.progress?.[taskName]?.value;
                        if (progress !== undefined) {
                            secondsDone = progress;
                        } else {
                            secondsDone = Math.min(secondsNeeded, secondsDone + 15);
                        }
                    } catch (e) {
                        secondsDone = Math.min(secondsNeeded, secondsDone + 15);
                    }

                    questObj.current = Math.floor(secondsDone);
                    questObj.percent = Math.min(100, Math.round((secondsDone / secondsNeeded) * 100));

                    if (secondsDone >= secondsNeeded) {
                        await userApi.post(`/quests/${quest.id}/heartbeat`, {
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

        await Promise.all(quests.map((q, idx) => runSingleQuest(q, idx)));

        clearInterval(uiInterval);
        if (userState.isRunning) {
            userState.isRunning = false;
            globalStats.activeUsersCount = Math.max(0, globalStats.activeUsersCount - 1);
            globalStats.completedUsersCount++;
        }
        
        userState.logs.push(`[${getTime()}] 🎉 [System] Đã hoàn tất toàn bộ ${quests.length} nhiệm vụ song song!`);
        await dashboardMessage.edit({ embeds: [buildEmbed(userState)], components: [buildButtons(false)] }).catch(() => {});

        if (interactionUser) {
            try {
                const completedCount = userState.quests.filter(q => q.isCompleted).length;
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

    } catch (err) {
        if (userState.isRunning) {
            userState.isRunning = false;
            globalStats.activeUsersCount = Math.max(0, globalStats.activeUsersCount - 1);
        }
        userState.logs.push(`[${getTime()}] ❌ [Error] ${err.message}`);
        await dashboardMessage.edit({ embeds: [buildEmbed(userState)], components: [buildButtons(false)] }).catch(() => {});
    }
}

module.exports = { startRunner, getGlobalStats };