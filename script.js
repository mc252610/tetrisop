const canvas = document.getElementById('tetris');
const context = canvas.getContext('2d');
const scoreElement = document.getElementById('score');
const storyElement = document.getElementById('story-text');
const startButton = document.getElementById('start-btn');

// 기존 UI 요소
const startScreen = document.getElementById('start-screen');
const gameContainer = document.getElementById('game-container');

// 동적 엔딩 UI 변수
let dynamicEndingScreen = null;
let dynamicNameTag = null;
let dynamicTextBox = null;
let dynamicChoiceBox = null;

context.scale(20, 20);

// --- 🔊 사운드 시스템 ---
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
const masterGain = audioCtx.createGain();
masterGain.gain.value = 0.3; 
masterGain.connect(audioCtx.destination);

const delayNode = audioCtx.createDelay();
delayNode.delayTime.value = 0.4; 
const feedbackGain = audioCtx.createGain();
feedbackGain.gain.value = 0.3; 

delayNode.connect(feedbackGain);
feedbackGain.connect(delayNode);
delayNode.connect(masterGain);

function playTypingSound(voiceType = 'default') {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    if (voiceType === 'mute') return;

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    
    const now = audioCtx.currentTime;

    if (voiceType === 'guard') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(80 + Math.random() * 20, now); 
        gain.gain.setValueAtTime(0.08, now); 
    } else if (voiceType === 'branch') {
        osc.type = 'sine'; 
        osc.frequency.setValueAtTime(600 + Math.random() * 150, now); 
        gain.gain.setValueAtTime(0.05, now);
    } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(300, now);
        gain.gain.setValueAtTime(0.01, now);
    }

    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.start();
    osc.stop(now + 0.05);
}

// ** BGM **
const waltzNotes = [220.00, 261.63, 329.63, 392.00, 440.00, 329.63, 261.63];
let noteIndex = 0;
let bgmTimeout = null;

function playMusicBox() {
    if (!isGameRunning && !isEndingMode) return;
    if (isPaused) return; 

    if (audioCtx.state === 'suspended') audioCtx.resume();

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    
    osc.type = 'sine'; 
    const baseFreq = waltzNotes[noteIndex % waltzNotes.length];
    const detuneAmount = (Math.random() - 0.5) * 20; 
    osc.frequency.value = baseFreq;
    osc.detune.value = detuneAmount;

    osc.connect(gain);
    gain.connect(masterGain);
    gain.connect(delayNode);

    const now = audioCtx.currentTime;
    
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.1, now + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 2.0); 

    osc.start(now);
    osc.stop(now + 2.0);

    noteIndex++;
    const rhythm = 800 + Math.random() * 200; 
    bgmTimeout = setTimeout(playMusicBox, rhythm);
}

function startBGM() {
    if (bgmTimeout) clearTimeout(bgmTimeout);
    noteIndex = 0;
    playMusicBox();
}
function stopBGM() {
    if (bgmTimeout) clearTimeout(bgmTimeout);
}

// --- 전역 변수 ---
let dropCounter = 0;
let dropInterval = 1000;
let lastTime = 0;
let requestId = null;
let isGameRunning = false;
let isPaused = false; 
let pauseToggleCount = 0; 
let isPauseLocked = false; 
let typingTimeout = null;
let noScoreBlockCount = 0;

let currentTypingContainer = null; 

const player = { pos: {x: 0, y: 0}, matrix: null, score: 0 };
let arena = createMatrix(12, 20);

const colors = [
    null, '#CD5C5C', '#8FBC8F', '#4682B4', '#D8BFD8', '#F0E68C', '#BC8F8F', '#708090'
];

// --- 💬 인게임 대사 (총 10개) ---
const originalDialogues = [
    "솜이 조금씩 모이고 있어요. 당신은 솜씨가 좋네요.",
    "바람이 많이 차가워요... 옷깃을 단단히 여미세요.",
    "폐허의 밤은 어둡지만, 당신이 있어 든든해요.",
    "2구역에 가면 따뜻한 수프를 먹을 수 있을까요?",
    "조심하세요. 발 밑이 미끄러워요.",
    "힘드시죠? 짐은 제가 들 테니 제게 기대세요.",
    "저 멀리 불빛이 보여요. 거의 다 온 것 같아요.",
    "이 폐허를 빠져나가면... 좋은 일이 생길 거예요.",
    "당신의 손은 참 따뜻하네요...",
    "포기하지 마세요. 우리는 갈 수 있어요."
];
let currentDialoguePool = [];

// --- 🎬 엔딩 대본 ---
const endingScript = [
    { name: "말하는 나뭇가지?", text: "정말 고생 많으셨어요. 당신 덕분에 무사히 왔네요." },
    { name: "말하는 나뭇가지?", text: "이 정도 솜이라면 충분할 거예요. 이제 들어갈 수 있어요." },
    { 
        name: null, 
        text: "(2구역 뒷문 앞. 철모를 쓴 2구역 경비병들이 길을 막아섰다. 나뭇가지는 솜 자루를 공손히 건넸다.)",
        choices: [
            { 
                label: "(상황을 지켜본다)", 
                nextLines: [
                    { name: "2구역 경비병", text: "정지. 물품 확인." },
                    { name: null, text: "(경비병이 솜 자루를 건조하게 받아 무게를 쟀다. 수량은 충분했다.)" }
                ]
            }
        ]
    },
    { name: "2구역 경비병", text: "입장료 확인. 통과... 잠깐." },
    { name: null, text: "(경비병의 시선이 나뭇가지의 낡은 망토 자락에 고정되었다. 순간 거센 바람이 불었다.)" },
    { name: null, text: "(펄럭이는 망토 아래로, 꽁꽁 숨겨두었던 날개 한 쌍이 적나라하게 드러났다.)" },
    { name: null, text: "(분명 천사의 깃털 날개였지만... 순백색이어야 할 깃털이 마치 악마처럼 붉은색으로 물들어 있었다.)" },
    { name: "2구역 경비병", text: "......이거 뭐야." },
    { name: "2구역 경비병", text: "저 붉은 날개... 설마 소문으로만 듣던 '에덴의 실패작'인가?" },
    { name: "말하는 나뭇가지?", text: "아... 그게, 저희는 그저 지나가려던..." },
    { name: "2구역 경비병", text: "시끄러워. 여기가 어디라고 기어와? 너 같은 건 수치다." },
    { name: "말하는 나뭇가지?", text: "저기, 제발... 저는 못 들어가도 괜찮으니, 이분이라도 들여보내 주시면..." },
    { name: "2구역 경비병", text: "안 들려? 재수 없게 굴지 말고 당장 꺼져!" },
    { name: "2구역 경비병", text: "한 번만 더 얼쩡거리면 그 흉물스러운 날개를 베어버리겠어." },
    { name: null, text: "(스릉. 2구역 경비병들의 서슬 퍼런 칼날이 우리를 향했다. 우리는 밀려나듯 다시 폐허로 돌아설 수밖에 없었다.)" },
    
    // --- 화면 전환 ---
    { name: null, text: "........." },
    { name: null, text: "(차가운 바람이 부는 폐허의 구석. 나뭇가지는 고개를 푹 숙인 채 말이 없었다.)" },
    { name: "말하는 나뭇가지?", text: "......죄송해요." },
    { name: "말하는 나뭇가지?", text: "저 때문에... 기껏 모은 솜도 다 잃고, 들어가지도 못하고..." },
    
    {
        name: null,
        text: "(나뭇가지의 얇은 어깨가 가늘게 떨리고 있었다.)",
        choices: [
            { 
                label: "괜찮아.", 
                nextLines: [
                    { name: "말하는 나뭇가지?", text: "안 괜찮아요... 당신은 따뜻한 곳에서 쉬어야 하는데..." }
                ]
            }
        ]
    },
    {
        name: null,
        text: "(나는 나뭇가지의 등 뒤에 돋아난 붉은 날개를 바라보았다.)",
        choices: [
            { 
                label: "그 날개는... 뭐야?", 
                nextLines: [
                    { name: "말하는 나뭇가지?", text: "아... 보셨군요. 흉측하죠?" }
                ]
            }
        ]
    },
    { name: "말하는 나뭇가지?", text: "저는... '네팔렘'이라고 불려요. 에덴의 실험실에서 만들어진 실패작이죠." },
    { name: "말하는 나뭇가지?", text: "천사의 형상에 악마의 힘을 주입하려 했대요. 하지만 결과는 끔찍했어요." },
    { name: "말하는 나뭇가지?", text: "날개는 천사처럼 돋아났지만, 색깔은 악마처럼 붉게 물들어버렸거든요." },
    { name: "말하는 나뭇가지?", text: "천사들은 저를 악마의 핏줄이라며 멸시하고, 악마들은 가짜라며 비웃었죠." },
    { name: "말하는 나뭇가지?", text: "그 어디에도 속하지 못한 채, 아주 오랫동안 이 폐허를 떠돌며 살았어요." },
    { name: null, text: "(나뭇가지는 씁쓸한 표정으로 자신의 붉은 깃털을 쓰다듬었다.)" },
    
    {
        name: null,
        text: "......",
        choices: [
            { 
                label: "왜 나를 도와주는 거야?", 
                nextLines: [
                    { name: "말하는 나뭇가지?", text: "......그건." },
                    { name: "말하는 나뭇가지?", text: "당신이... 저와 닮아 보였거든요." }
                ]
            }
        ]
    },
    { name: "말하는 나뭇가지?", text: "폐허 속 무너진 건물 잔해에서, 낡은 동면 캡슐을 발견했어요." },
    { name: "말하는 나뭇가지?", text: "전력은 끊기기 직전이었고, 유리는 금이 가고 있었죠. 그 안에서 당신이 잠들어 있었어요." },
    { name: "말하는 나뭇가지?", text: "아무도 없는 차가운 곳에 홀로 버려진 모습이... 꼭 저를 보는 것 같아서 외면할 수가 없었어요." },
    { name: "말하는 나뭇가지?", text: "그래서 캡슐을 부수고 당신을 깨웠어요. 당신만은... 저처럼 외롭지 않길 바랐거든요." },
    { name: null, text: "(바람이 윙윙거리며 폐허를 휘감았다. 나뭇가지는 몸을 움츠리며 바람을 막아주려 애썼다.)" },
    { name: "말하는 나뭇가지?", text: "바람이 차네요... 죄송해요, 제가 더 능력이 있었다면..." },

    {
        name: null,
        text: "(우리는 다시 갈 곳을 잃었다.)",
        choices: [
            { 
                label: "이제 어디로 가?", 
                nextLines: [
                    { name: "말하는 나뭇가지?", text: "......" },
                    { name: "말하는 나뭇가지?", text: "사실... 저도 잘 모르겠어요." }
                ]
            }
        ]
    },
    { name: "말하는 나뭇가지?", text: "하지만... 여기서 아주 먼 곳에, 8구역이라는 곳이 있대요." },
    { name: "말하는 나뭇가지?", text: "그곳은 다양한 종족들이 모여 사는 곳이라... 저 같은 혼혈도, 갈 곳 없는 사람도 받아줄지 몰라요." },
    { name: "말하는 나뭇가지?", text: "거리는 멀고 험하겠지만... 저와 함께 가보시겠어요?" },
    { name: "말하는 나뭇가지?", text: "(나뭇가지는 조심스럽게, 하지만 간절한 눈빛으로 내게 손을 내밀었다.)" },

    { name: null, text: "나는 내가 누군지도 모른다." },
    { name: null, text: "내가 왜 여기 버려졌는지도 모른다." },
    { name: null, text: "하지만, 텅 빈 나의 곁을 지켜주는 이 따뜻한 존재와 함께라면..." }, 
    { name: null, text: "어떻게든 나아가다 보면. 언젠가 우리를 위한 길이 보이지 않을까." },

    { name: null, text: "- 바른 길, 생명의 길을 가리라 -" }
];

let scriptIndex = 0;
let isEndingMode = false;
let isTypingEnding = false;
let isWaitingForChoice = false;
let isLineLocked = false; 
let isEndingIntro = false; 
let isFetchingNextLine = false; 

// --- 텍스트 출력 및 삭제 로직 ---
function scheduleRemoval(element, delay = 10000) {
    if (!element || element.dataset.isRemoving === "true") return;
    
    element.dataset.isRemoving = "true"; 

    setTimeout(() => {
        if (element && element.parentNode) {
            element.style.opacity = "0"; 
            setTimeout(() => {
                if (element.parentNode) {
                    element.parentNode.removeChild(element);
                }
            }, 2100); 
        }
    }, delay);
}

function typeMessage(text, color = null, voiceType = 'default') {
    if (typingTimeout) {
        clearTimeout(typingTimeout);
        typingTimeout = null;
        if (currentTypingContainer) {
            scheduleRemoval(currentTypingContainer, 10000); 
        }
    }

    const lineContainer = document.createElement('div');
    lineContainer.style.marginBottom = "5px"; 
    lineContainer.style.transition = "opacity 2s ease"; 
    lineContainer.style.opacity = "1";

    const promptSpan = document.createElement('span');
    promptSpan.innerText = "> ";
    promptSpan.style.color = "#aaa"; 
    lineContainer.appendChild(promptSpan);

    const textSpan = document.createElement('span');
    if (color) textSpan.style.color = color;
    lineContainer.appendChild(textSpan);

    storyElement.appendChild(lineContainer);
    storyElement.scrollTop = storyElement.scrollHeight;

    currentTypingContainer = lineContainer;

    let i = 0;
    function type() {
        if (i < text.length) {
            textSpan.innerHTML += text.charAt(i);
            playTypingSound(voiceType);
            i++;
            storyElement.scrollTop = storyElement.scrollHeight;
            typingTimeout = setTimeout(type, 50);
        } else {
            typingTimeout = null;
            currentTypingContainer = null; 
            scheduleRemoval(lineContainer, 10000); 
        }
    }
    type();
}

function speakTree(forceText = null) {
    if (forceText) { typeMessage(forceText, null, 'branch'); return; }
    
    // [수정됨] 대사 풀이 비어있으면 아무것도 하지 않음 (중복 방지)
    if (currentDialoguePool.length === 0) {
        return; 
    }
    
    const randomIndex = Math.floor(Math.random() * currentDialoguePool.length);
    const text = currentDialoguePool[randomIndex];
    currentDialoguePool.splice(randomIndex, 1); 
    typeMessage(text, null, 'branch');
}

// ============================================
//   엔딩 화면 생성
// ============================================
function createEndingUI() {
    const oldScreen = document.getElementById('dynamic-ending-screen');
    if (oldScreen) oldScreen.remove();

    dynamicEndingScreen = document.createElement('div');
    dynamicEndingScreen.id = 'dynamic-ending-screen';
    
    Object.assign(dynamicEndingScreen.style, {
        position: 'fixed',
        top: '0',
        left: '0',
        width: '100vw',
        height: '100vh',
        backgroundColor: '#000',
        zIndex: '2147483647',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-end',
        alignItems: 'center',
        opacity: '0',
        transition: 'opacity 3s ease',
        pointerEvents: 'auto',
        boxSizing: 'border-box',
        paddingBottom: '5vh'
    });

    dynamicChoiceBox = document.createElement('div');
    Object.assign(dynamicChoiceBox.style, {
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        marginBottom: '15px',
        width: '90%',
        maxWidth: '800px',
        opacity: '1'
    });

    dynamicNameTag = document.createElement('div');
    Object.assign(dynamicNameTag.style, {
        alignSelf: 'center',
        width: '90%',
        maxWidth: '800px',
        marginBottom: '5px',
        fontSize: '16px',
        fontWeight: 'bold',
        textAlign: 'left',
        color: '#fff',
        display: 'none'
    });

    dynamicTextBox = document.createElement('div');
    Object.assign(dynamicTextBox.style, {
        width: '90%',
        maxWidth: '800px',
        height: 'auto',
        minHeight: '120px',
        backgroundColor: 'rgba(20, 20, 20, 0.95)',
        border: '2px solid #fff',
        borderRadius: '10px',
        padding: '20px',
        color: '#fff',
        fontSize: '18px',
        fontFamily: 'monospace',
        lineHeight: '1.6',
        marginBottom: '20px',
        boxShadow: '0 0 15px rgba(255, 255, 255, 0.2)',
        opacity: '0', 
        transition: 'opacity 0.8s ease'
    });

    dynamicEndingScreen.appendChild(dynamicChoiceBox);
    dynamicEndingScreen.appendChild(dynamicNameTag);
    dynamicEndingScreen.appendChild(dynamicTextBox);
    
    document.body.appendChild(dynamicEndingScreen);
    
    dynamicEndingScreen.addEventListener('click', advanceEnding);
}

function startEndingSequence() {
    if (isEndingMode) return; 

    isGameRunning = false;
    isEndingMode = true;
    isEndingIntro = true; 
    
    if (requestId) cancelAnimationFrame(requestId);
    if (typingTimeout) clearTimeout(typingTimeout);

    gameContainer.style.transition = 'opacity 3s ease-out';
    gameContainer.style.opacity = '0';
    gameContainer.style.pointerEvents = 'none';

    createEndingUI();

    setTimeout(() => {
        dynamicEndingScreen.style.opacity = '1';
    }, 100);

    setTimeout(() => {
        gameContainer.style.display = 'none';
        scriptIndex = 0;
        isEndingIntro = false; 
        showNextEndingLine();
    }, 3100);
}

function showNextEndingLine() {
    if (scriptIndex >= endingScript.length) return;
    if (isFetchingNextLine) return; 
    
    isFetchingNextLine = true;
    const line = endingScript[scriptIndex];

    isLineLocked = true;
    setTimeout(() => {
        isLineLocked = false;
    }, 1000);
    
    let currentVoice = 'default';
    if (line.name) {
        dynamicNameTag.style.display = 'block';
        dynamicNameTag.innerHTML = '';
        
        const badge = document.createElement('span');
        badge.innerText = line.name;
        badge.style.padding = '5px 10px';
        badge.style.borderRadius = '5px';
        
        if (line.name === "나") {
            badge.style.backgroundColor = "#555";
            badge.style.color = "#fff";
            currentVoice = 'mute'; 
        } else if (line.name === "2구역 경비병") {
            badge.style.backgroundColor = "#2a3b4c"; 
            badge.style.color = "#dcdcdc";
            currentVoice = 'guard';
        } else {
            badge.style.backgroundColor = "#2F4F4F"; 
            badge.style.color = "#F0E68C"; 
            currentVoice = 'branch';
        }
        dynamicNameTag.appendChild(badge);

    } else {
        dynamicNameTag.style.display = 'none';
        currentVoice = 'default';
    }

    dynamicTextBox.style.opacity = '0';
    dynamicTextBox.innerHTML = "";
    isTypingEnding = true;
    isWaitingForChoice = false;
    dynamicChoiceBox.innerHTML = ""; 

    setTimeout(() => {
        dynamicTextBox.style.opacity = '1';
        isFetchingNextLine = false; 
        
        let i = 0;
        function typeEnding() {
            if (i < line.text.length) {
                dynamicTextBox.innerHTML += line.text.charAt(i);
                playTypingSound(currentVoice);
                i++;
                const speed = 40 + Math.random() * 20; 
                typingTimeout = setTimeout(typeEnding, speed);
            } else {
                isTypingEnding = false;
                if (line.choices) {
                    isWaitingForChoice = true;
                    showChoices(line.choices);
                } else {
                    scriptIndex++;
                }
            }
        }
        typeEnding();
    }, 100);
}

function showChoices(choices) {
    choices.forEach(choice => {
        const btn = document.createElement('button');
        btn.innerText = choice.label;
        
        Object.assign(btn.style, {
            padding: '15px',
            fontSize: '18px',
            cursor: 'pointer',
            backgroundColor: '#222',
            color: '#fff',
            border: '1px solid #fff',
            borderRadius: '5px',
            textAlign: 'center',
            marginBottom: '10px'
        });

        btn.onmouseover = () => btn.style.backgroundColor = '#444';
        btn.onmouseout = () => btn.style.backgroundColor = '#222';
        
        btn.onclick = (e) => { 
            e.stopPropagation(); 
            handleChoice(choice); 
        };
        dynamicChoiceBox.appendChild(btn);
    });
}

function handleChoice(choice) {
    const playerLine = { name: "나", text: choice.label };
    const linesToInsert = [playerLine];
    if (choice.nextLines) linesToInsert.push(...choice.nextLines);
    endingScript.splice(scriptIndex + 1, 0, ...linesToInsert);
    scriptIndex++; 
    
    dynamicChoiceBox.innerHTML = "";
    showNextEndingLine();
}

function advanceEnding() {
    if (!isEndingMode || isWaitingForChoice) return;
    if (isEndingIntro) return; 
    if (isLineLocked) return;
    if (isFetchingNextLine) return; 
    if (!dynamicEndingScreen || parseFloat(dynamicEndingScreen.style.opacity) < 1) return;

    if (isTypingEnding && typingTimeout) {
        clearTimeout(typingTimeout);
        const line = endingScript[scriptIndex < endingScript.length ? scriptIndex : scriptIndex - 1];
        if (line) dynamicTextBox.innerHTML = line.text;
        isTypingEnding = false;
        if (line.choices) {
            isWaitingForChoice = true;
            showChoices(line.choices);
        } else {
            scriptIndex++;
        }
        return;
    }
    
    if (scriptIndex < endingScript.length) showNextEndingLine();
    else location.reload(); 
}

// --- 테트리스 게임 로직 ---
function createMatrix(w, h) {
    const matrix = [];
    while (h--) matrix.push(new Array(w).fill(0));
    return matrix;
}

function createPiece(type) {
    if (type === 'I') return [[0, 1, 0, 0],[0, 1, 0, 0],[0, 1, 0, 0],[0, 1, 0, 0]];
    if (type === 'L') return [[0, 2, 0],[0, 2, 0],[0, 2, 2]];
    if (type === 'J') return [[0, 3, 0],[0, 3, 0],[3, 3, 0]];
    if (type === 'O') return [[4, 4],[4, 4]];
    if (type === 'Z') return [[5, 5, 0],[0, 5, 5],[0, 0, 0]];
    if (type === 'S') return [[0, 6, 6],[6, 6, 0],[0, 0, 0]];
    if (type === 'T') return [[0, 7, 0],[7, 7, 7],[0, 0, 0]];
}

function drawMatrix(matrix, offset) {
    matrix.forEach((row, y) => {
        row.forEach((value, x) => {
            if (value !== 0) {
                if (typeof value === 'object') {
                    context.fillStyle = '#444'; 
                    context.fillRect(x + offset.x, y + offset.y, 1, 1);
                    if (value.fade > 0) {
                        context.globalAlpha = value.fade;
                        context.fillStyle = colors[value.value];
                        context.fillRect(x + offset.x, y + offset.y, 1, 1);
                        context.globalAlpha = 1.0; 
                    }
                } else {
                    context.fillStyle = colors[value];
                    context.fillRect(x + offset.x, y + offset.y, 1, 1);
                }
                context.strokeStyle = '#000';
                context.lineWidth = 0.05;
                context.strokeRect(x + offset.x, y + offset.y, 1, 1);
            }
        });
    });
}

function draw() {
    context.fillStyle = '#000';
    context.fillRect(0, 0, canvas.width, canvas.height);
    drawMatrix(arena, {x: 0, y: 0});
    if (player.matrix) drawMatrix(player.matrix, player.pos);
}

function merge(arena, player) {
    player.matrix.forEach((row, y) => {
        row.forEach((value, x) => {
            if (value !== 0) {
                arena[y + player.pos.y][x + player.pos.x] = { value: value, fade: 1.0 };
            }
        });
    });
    noScoreBlockCount++;
}

function updateArenaFade(deltaTime) {
    const fadeSpeed = 0.0003; 
    for (let y = 0; y < arena.length; ++y) {
        for (let x = 0; x < arena[y].length; ++x) {
            const cell = arena[y][x];
            if (cell && typeof cell === 'object') {
                if (cell.fade > 0) {
                    cell.fade -= fadeSpeed * deltaTime;
                    if (cell.fade < 0) cell.fade = 0;
                }
            }
        }
    }
}

function rotate(matrix, dir) {
    for (let y = 0; y < matrix.length; ++y) {
        for (let x = 0; x < y; ++x) {
            [matrix[x][y], matrix[y][x]] = [matrix[y][x], matrix[x][y]];
        }
    }
    if (dir > 0) matrix.forEach(row => row.reverse());
    else matrix.reverse();
}

function playerRotate(dir) {
    const pos = player.pos.x;
    let offset = 1;
    rotate(player.matrix, dir);
    while (collide(arena, player)) {
        player.pos.x += offset;
        offset = -(offset + (offset > 0 ? 1 : -1));
        if (offset > player.matrix[0].length) {
            rotate(player.matrix, -dir);
            player.pos.x = pos;
            return;
        }
    }
}

function playerDrop() {
    player.pos.y++;
    if (collide(arena, player)) {
        player.pos.y--;
        merge(arena, player);
        playerReset();
        arenaSweep(); 
        updateScoreOnly();
    }
    dropCounter = 0;
}

function playerMove(offset) {
    player.pos.x += offset;
    if (collide(arena, player)) {
        player.pos.x -= offset;
    }
}

function playerReset() {
    if (noScoreBlockCount >= 6) {
        speakTree("저런... 운이 좋지 않네요."); 
        noScoreBlockCount = 0;
    }
    const pieces = 'ILJOTSZ';
    player.matrix = createPiece(pieces[pieces.length * Math.random() | 0]);
    player.pos.y = 0;
    player.pos.x = (arena[0].length / 2 | 0) - (player.matrix[0].length / 2 | 0);
    if (collide(arena, player)) gameOver();
}

function collide(arena, player) {
    const m = player.matrix;
    const o = player.pos;
    for (let y = 0; y < m.length; ++y) {
        for (let x = 0; x < m[y].length; ++x) {
            if (m[y][x] !== 0 && (arena[y + o.y] && arena[y + o.y][x + o.x]) !== 0) {
                return true;
            }
        }
    }
    return false;
}

function arenaSweep() {
    let rowCount = 0;
    outer: for (let y = arena.length - 1; y > 0; --y) {
        for (let x = 0; x < arena[y].length; ++x) {
            if (arena[y][x] === 0) continue outer;
        }
        const row = arena.splice(y, 1)[0].fill(0);
        arena.unshift(row);
        ++y;
        rowCount++;
    }

    if (rowCount > 0) {
        // [수정됨] 1줄당 10점
        player.score += rowCount * 10; 
        noScoreBlockCount = 0;
        
        // [수정됨] 200점 도달 시 엔딩
        if (player.score >= 200) { startEndingSequence(); return; }
        
        // [수정됨] 20점마다 대사 출력 (단, 0점 제외)
        if (player.score > 0 && player.score % 20 === 0) speakTree();
    }
}

function updateScoreOnly() {
    scoreElement.innerText = player.score;
}

function gameOver() {
    isGameRunning = false;
    stopBGM(); 
    cancelAnimationFrame(requestId);
    typeMessage("이젠.. 어떻게 해야 할 지 모르겠어요..", "#CD5C5C", 'branch');
}

function update(time = 0) {
    if (!isGameRunning || isPaused) return; 

    const deltaTime = time - lastTime;
    lastTime = time;
    dropCounter += deltaTime;
    
    if (dropCounter > dropInterval) playerDrop();
    updateArenaFade(deltaTime);
    draw();
    requestId = requestAnimationFrame(update);
}

// ** 게임 시작 **
function startGame() {
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }

    startScreen.classList.add('hidden'); 
    startScreen.style.display = 'none'; 
    
    const oldScreen = document.getElementById('dynamic-ending-screen');
    if (oldScreen) oldScreen.remove();

    gameContainer.classList.remove('hidden');
    gameContainer.style.opacity = '1';
    gameContainer.style.display = 'flex';
    gameContainer.style.pointerEvents = 'auto';

    isGameRunning = true; 
    isEndingMode = false;
    isPaused = false;
    pauseToggleCount = 0; 
    isPauseLocked = false; 
    isEndingIntro = false;
    isFetchingNextLine = false;

    startBGM();

    arena.forEach(row => row.fill(0));
    player.score = 0;
    dropCounter = 0;
    
    isWaitingForChoice = false;
    currentDialoguePool = [...originalDialogues];
    noScoreBlockCount = 0;
    
    storyElement.innerHTML = "";
    typeMessage("2구역 뒷문까지... 솜을 모아야 해요.", null, 'branch');
    updateScoreOnly();
    playerReset();

    lastTime = performance.now();
    update(performance.now());
}

// 마우스 오른쪽 클릭 일시정지
document.addEventListener('contextmenu', (e) => {
    e.preventDefault(); 
    if (!isGameRunning || isEndingMode || isPauseLocked) return; 

    isPaused = !isPaused; 

    if (isPaused) {
        if (requestId) cancelAnimationFrame(requestId);
        if (bgmTimeout) clearTimeout(bgmTimeout);
        
        pauseToggleCount++; 

        if (pauseToggleCount >= 5) {
            speakTree("방금과 같은 느낌.. 일단 막긴 막았는데..");
            isPauseLocked = true; 
            
            setTimeout(() => {
                isPauseLocked = false;
                pauseToggleCount = 0;
            }, 5000);

        } else {
            const randomTexts = [
                "방금 무언가가 느껴진 거 같은데.. 저만 느낀건가요?",
                "누군가 간섭하고 있는 것 같아요..",
                "이상하고.. 기묘한 느낌이.."
            ];
            const rand = Math.floor(Math.random() * randomTexts.length);
            speakTree(randomTexts[rand]);
        }
        
    } else {
        lastTime = performance.now(); 
        update(performance.now());
        playMusicBox(); 
    }
});

startButton.onclick = null;
startButton.addEventListener('click', (e) => {
    e.preventDefault(); 
    startGame();
});

document.onkeydown = null; 
document.addEventListener('keydown', event => {
    if (isEndingMode) {
        if (!isWaitingForChoice) advanceEnding();
        return;
    }
    if (!isGameRunning || isPaused) return; 
    
    const key = event.key.toLowerCase(); 
    if (key === 'arrowleft') playerMove(-1);
    else if (key === 'arrowright') playerMove(1);
    else if (key === 'arrowdown') { playerDrop(); event.preventDefault(); }
    else if (key === 'arrowup' || key === 'w' || key === 'x') { playerRotate(1); event.preventDefault(); }
    else if (key === 'q' || key === 'z') playerRotate(-1);
});