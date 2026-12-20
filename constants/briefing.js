// The rules, written once. The first-launch briefing slides and the Field manual
// both read from here so they can't drift apart.
export const BRIEFING = [
    {
        id: '1', label: 'Briefing', icon: 'search-outline',
        title: 'Act natural',
        short: 'Everyone gets secret missions. Pull them off in plain sight before the deadline.',
        long: 'Everyone gets secret missions. Pull them off in plain sight before the deadline, without anyone catching on.',
    },
    {
        id: '2', label: 'Operations', icon: 'qr-code-outline',
        title: 'Start an operation',
        short: 'Everyone’s phone: each agent plays on their own. One phone: pass it round.',
        long: 'On everyone’s phone, agents join by scanning the host’s code or from their friends list. On one phone, add everyone’s names and pass it round so each agent reads their missions in secret.',
    },
    {
        id: '3', label: 'Rules', icon: 'options-outline',
        title: 'Set the rules',
        short: 'The host picks a pack, missions and reports per agent, the debrief time and the live feed.',
        long: 'The host picks a mission pack, how many missions and reports each agent gets, when the debrief is, and whether the live intel feed is on.',
    },
    {
        id: '4', label: 'Missions', icon: 'mail-unread-outline',
        title: 'Complete your missions',
        short: 'Mark each one done yourself. It’s on honour: the debrief reveals everything.',
        long: 'Mark each mission done yourself as soon as you pull it off. It’s on honour, and the debrief reveals everyone’s missions, so play fair.',
    },
    {
        id: '5', label: 'Report', icon: 'eye-outline',
        title: 'Spot it. Report it.',
        short: 'Admit a fair catch and you lose a mission. A wrong report wastes one of yours.',
        long: 'Think someone’s mid-mission? Report them and say what you saw. If they admit it, they forfeit a mission. If you’re wrong, you’ve used up one of your reports.',
    },
    {
        id: '6', label: 'Debrief', icon: 'trophy-outline',
        title: 'How to win',
        short: 'Most missions completed wins. Tied? Most catches, then fewest failed.',
        long: 'Most missions completed when the clock runs out wins. Tied? Most catches decides it, then fewest failed missions. Good luck, Agent.',
    },
];
