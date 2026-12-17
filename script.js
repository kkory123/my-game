console.log("게임 스크립트 실행 확인");

// HTML에서 id가 "game"인 캔버스 요소를 가져옵니다.
const canvas = document.getElementById("game");
// 캔버스에 2D 그림을 그리는 도구를 가져옵니다.
const ctx = canvas.getContext("2d");
const lobbyCanvas = document.getElementById("lobby");
const lobbyCtx = lobbyCanvas.getContext("2d");
const lobbyScreen = document.getElementById("lobby-screen");
const gameScreen = document.getElementById("game-screen");
const startButton = document.getElementById("start-btn");
const lobbyTitleImage = new Image();
lobbyTitleImage.src = "img/CrossyRoad_clear.png";
const carRedImage = new Image();
let carRedImageLoaded = false;
carRedImage.addEventListener("load", () => {
  carRedImageLoaded = true;
});
carRedImage.addEventListener("error", () => {
  console.error("장애물 이미지(img/car_red.png)를 불러오지 못했습니다.");
});
carRedImage.src = "img/car_red.png";
const carBlueImage = new Image();
let carBlueImageLoaded = false;
carBlueImage.addEventListener("load", () => {
  carBlueImageLoaded = true;
});
carBlueImage.addEventListener("error", () => {
  console.error("플레이어 이미지(img/car_blue_1.png)를 불러오지 못했습니다.");
});
carBlueImage.src = "img/car_blue_1.png";
const flagImage = new Image();
let flagImageLoaded = false;
flagImage.addEventListener("load", () => {
  flagImageLoaded = true;
});
flagImage.addEventListener("error", () => {
  console.error("도착지 이미지(img/flag.png)를 불러오지 못했습니다.");
});
flagImage.src = "img/flag.png";
const hitSound = new Audio("sound/hit.mp3");
hitSound.preload = "auto";

// 장애물 속도 설정 (픽셀/프레임)
const obstacleMinSpeed = 8;
const obstacleMaxSpeed = 10;
const stageStartDuration = 1.2;
const stageClearDuration = 1.2;

// 장애물은 이전 크기를 유지하고, 플레이어는 이미지 비율에 맞춰 크기를 조정합니다.
const obstacleWidth = 42 * 1.2 * 1.2;
const obstacleHeight = 28 * 1.2;
const playerHeight = obstacleWidth;
const playerWidth = (playerHeight * 71) / 131;

// 디버그 정보와 빨간 테두리 히트박스를 표시할지 설정합니다.
let showDebug = false;
let showHitbox = showDebug;

/*
| 속도 변동(stage1 기준) | 내 체감 | 조정한 것 |
|---|---|---|
| 최저 4 / 최고 6 (이하 4 / 6) | 너무 빠름 | 시작 속도를 최저, 최고치 -2.5 |
| 1.5 / 3.5 | 다소 느림 | 최저, 최고치 +0.5 |
| 2 / 4 | 다소 적당 | 속도는 적당. 플레이어 속도 변화 필요? |
*/

function getStageObstacleSpeeds(stage) {
  // Stage 1 기준 속도에서 스테이지마다 최저·최고 속도를 0.5씩 올립니다.
  const stageSpeedIncrease = (stage - 1) * 0.5;
  const speedAdjustment = -6.5 + stageSpeedIncrease;
  return {
    minSpeed: obstacleMinSpeed + speedAdjustment,
    maxSpeed: obstacleMaxSpeed + speedAdjustment,
  };
}

function applyObstacleSpeed(obstacle, stage, previousSpeed, speedRatio) {
  const { minSpeed, maxSpeed } = getStageObstacleSpeeds(stage);
  const speedVariation = speedRatio === undefined ? Math.random() : speedRatio;
  let nextSpeed = minSpeed + speedVariation * (maxSpeed - minSpeed);
  if (nextSpeed === previousSpeed) {
    nextSpeed = previousSpeed === minSpeed ? maxSpeed : minSpeed;
  }
  obstacle.speed = nextSpeed;
}

// 화면 크기에 맞춘 길과 사각형의 크기, 위치를 모아 둡니다.
const destinationSize = 32;
const livesTextX = 12;
const livesTextY = 28;
const livesFont = "20px sans-serif";
const startingLives = 3;

// 플레이어 이동 속도와 프레임 간 최대 시간을 정합니다.
/*
| 120 | 다소 느림 | 탈락 |
| 240 | 적당 | 채택 |
| 300 | 다소 빠름? | 탈락 |

++ 다소 느리므로 360으로 조정 / 26.11.23
*/
const playerSpeed = 360;
const playerTurnSpeed = Math.PI * 4;
const maxFrameTime = 0.05;

// 누르고 있는 키와 플레이어의 이동량을 기록합니다.
const keys = {};
let playerOffsetX = 0;
let playerOffsetY = 0;
let playerRotation = 0;
let targetPlayerRotation = 0;
let previousFrameTime = 0;
let gameState = "lobby";
let lives = startingLives;
let currentStage = 1;
let stageTimerRemaining = 0;
let pausedFromState = null;
let isMuted = false;
let hitSoundAvailable = true;
let wasColliding = false;

function clearKeys() {
  Object.keys(keys).forEach((key) => {
    keys[key] = false;
  });
}

function resetPlayerPosition() {
  playerOffsetX = 0;
  playerOffsetY = 0;
  playerRotation = 0;
  targetPlayerRotation = 0;
}

function handleHitSoundError(error) {
  if (!hitSoundAvailable) {
    return;
  }
  hitSoundAvailable = false;
  console.warn("충돌 효과음을 재생할 수 없습니다.", error);
}

hitSound.addEventListener("error", handleHitSoundError);

function playHitSound() {
  if (isMuted || !hitSoundAvailable) {
    return;
  }

  try {
    hitSound.currentTime = 0;
    const playback = hitSound.play();
    if (playback) {
      playback.catch(handleHitSoundError);
    }
  } catch (error) {
    handleHitSoundError(error);
  }
}

// 두 사각형이 가로와 세로 방향 모두에서 겹치는지 확인합니다.
function checkCollision(rectA, rectB) {
  return (
    rectA.x < rectB.x + rectB.width &&
    rectA.x + rectA.width > rectB.x &&
    rectA.y < rectB.y + rectB.height &&
    rectA.y + rectA.height > rectB.y
  );
}

function getPlayerBounds(rotation) {
  const cosine = Math.abs(Math.cos(rotation));
  const sine = Math.abs(Math.sin(rotation));
  return {
    width: playerWidth * cosine + playerHeight * sine,
    height: playerWidth * sine + playerHeight * cosine,
  };
}

function updatePlayerRotation(horizontalDirection, verticalDirection, deltaTime) {
  if (horizontalDirection !== 0 || verticalDirection !== 0) {
    targetPlayerRotation =
      Math.atan2(verticalDirection, horizontalDirection) + Math.PI / 2;
  }

  const angleDifference = Math.atan2(
    Math.sin(targetPlayerRotation - playerRotation),
    Math.cos(targetPlayerRotation - playerRotation),
  );
  const rotationStep = Math.min(
    Math.abs(angleDifference),
    playerTurnSpeed * deltaTime,
  );
  playerRotation += Math.sign(angleDifference) * rotationStep;
}

// 방향키와 스페이스바가 페이지를 스크롤하지 않도록 막습니다.
function preventPageScroll(event) {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) {
    event.preventDefault();
  }
}

window.addEventListener("keydown", (event) => {
  preventPageScroll(event);
  if (event.code === "KeyV" && !event.repeat) {
    showDebug = !showDebug;
    showHitbox = showDebug;
  }
  if (event.code === "KeyM" && !event.repeat) {
    isMuted = !isMuted;
    hitSound.muted = isMuted;
  }
  if (event.code === "Space" && !event.repeat) {
    if (gameState === "paused") {
      gameState = pausedFromState;
      pausedFromState = null;
      previousFrameTime = 0;
      clearKeys();
    } else if (["stageStart", "playing", "stageClear"].includes(gameState)) {
      pausedFromState = gameState;
      gameState = "paused";
      previousFrameTime = 0;
      clearKeys();
    }
    return;
  }
  if (gameState === "gameover" && event.code === "KeyR" && !event.repeat) {
    resetGame();
    return;
  }
  keys[event.code] = true;
});

window.addEventListener("keyup", (event) => {
  preventPageScroll(event);
  keys[event.code] = false;
});

// 장애물이 달리는 여섯 레인의 번호와 레인별 속도 비율을 정합니다.
const obstacleLanes = [
  { lane: 2 },
  { lane: 3 },
  { lane: 4 },
  { lane: 5 },
  { lane: 6 },
  { lane: 7 },
];
let obstacles = [];

function getLaneObstacleLayout(stage) {
  const minGap = 3 * obstacleWidth;
  const maxGap = 5 * obstacleWidth;
  // 모든 차량이 레인 안에 함께 들어와도 최소 간격을 유지할 수 있는 대수로 제한합니다.
  const maxVehicleCount = Math.max(
    1,
    Math.floor((canvas.width + minGap) / (obstacleWidth + minGap)),
  );
  const vehicleCount = Math.min(Math.max(1, Math.floor(stage)), maxVehicleCount);

  return { vehicleCount, minGap, maxGap };
}

function createStageObstacles(stage) {
  const { vehicleCount, minGap, maxGap } = getLaneObstacleLayout(stage);
  // 서로 다른 진입 오프셋을 섞어 스테이지 시작 때 레인들이 일렬로 보이지 않게 합니다.
  const laneStartOffsets = obstacleLanes.map(
    (_, laneIndex) => laneIndex * obstacleWidth * 0.8,
  );
  for (let index = laneStartOffsets.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [laneStartOffsets[index], laneStartOffsets[swapIndex]] = [
      laneStartOffsets[swapIndex],
      laneStartOffsets[index],
    ];
  }

  return obstacleLanes.flatMap(({ lane }, laneIndex) => {
    const speedRatio = laneIndex / (obstacleLanes.length - 1);
    const laneStartOffset = laneStartOffsets[laneIndex];
    let x = canvas.width + laneStartOffset;

    return Array.from({ length: vehicleCount }, (_, vehicleIndex) => {
      const gapStep = (laneIndex + vehicleIndex + stage) % 3;
      const gap = minGap + (gapStep / 2) * (maxGap - minGap);
      const obstacle = {
        x,
        lane,
        laneStartOffset,
        active: true,
        speed: 0,
      };
      applyObstacleSpeed(obstacle, stage, undefined, speedRatio);
      x += obstacleWidth + gap;
      return obstacle;
    });
  });
}

function tryRespawnObstacles() {
  const { minGap, maxGap } = getLaneObstacleLayout(currentStage);

  obstacleLanes.forEach(({ lane }) => {
    const laneObstacles = obstacles.filter((obstacle) => obstacle.lane === lane);
    const waitingObstacle = laneObstacles.find((obstacle) => !obstacle.active);
    if (!waitingObstacle) {
      return;
    }

    const activeObstacles = laneObstacles.filter((obstacle) => obstacle.active);
    const spawnX = canvas.width + waitingObstacle.laneStartOffset;
    if (activeObstacles.length > 0) {
      const rightmostObstacle = activeObstacles.reduce((rightmost, obstacle) =>
        obstacle.x > rightmost.x ? obstacle : rightmost,
      );
      const gap = spawnX - (rightmostObstacle.x + obstacleWidth);
      // 화면 가장자리에서 간격 범위에 들어왔을 때만 대기 차량을 투입합니다.
      if (gap < minGap || gap > maxGap) {
        return;
      }
    }

    waitingObstacle.x = spawnX;
    waitingObstacle.active = true;
  });
}

function initializeStage(resetPausedState) {
  lives = startingLives;
  wasColliding = false;
  if (resetPausedState) {
    pausedFromState = null;
  }
  clearKeys();
  obstacles = createStageObstacles(currentStage);
  stageTimerRemaining = stageStartDuration;
  gameState = "stageStart";
}

// 새 게임 상태를 초기화하고 첫 스테이지를 시작합니다.
function resetGame() {
  currentStage = 1;
  resetPlayerPosition();
  previousFrameTime = 0;
  initializeStage(true);
}

function startNextStage() {
  currentStage += 1;
  resetPlayerPosition();
  initializeStage(false);
}

function drawBackground(context, targetCanvas) {
  const roadHeight = targetCanvas.height / 8;

  // 화면 전체를 초록색 들판으로 채웁니다.
  context.fillStyle = "#4caf50";
  context.fillRect(0, 0, targetCanvas.width, targetCanvas.height);

  // 화면 아래쪽 1/8과 위쪽 1/8을 회색 길로 그립니다.
  context.fillStyle = "#777";
  context.fillRect(0, targetCanvas.height - roadHeight, targetCanvas.width, roadHeight);
  context.fillRect(0, 0, targetCanvas.width, roadHeight);

  // 장애물이 다니는 여섯 레인을 짙은 회색으로 칠합니다.
  context.fillStyle = "#333";
  context.fillRect(0, roadHeight, targetCanvas.width, roadHeight * 6);

  // 레인 경계를 얇은 노란색 선으로 표시합니다.
  context.strokeStyle = "#ffd600";
  context.lineWidth = 2;
  for (let laneEdge = 1; laneEdge <= 7; laneEdge += 1) {
    const y = laneEdge * roadHeight;
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(targetCanvas.width, y);
    context.stroke();
  }

  // 각 레인 중앙에 일정한 간격으로 흰색 도로 표시를 그립니다.
  context.fillStyle = "white";
  for (let lane = 2; lane <= 7; lane += 1) {
    const markerY = (lane - 0.5) * roadHeight - 2;
    for (let x = 16; x < targetCanvas.width; x += 48) {
      context.fillRect(x, markerY, 18, 4);
    }
  }
}

function updateGame(deltaTime) {
  const stateAtFrameStart = gameState;
  if (stateAtFrameStart === "stageStart") {
    stageTimerRemaining -= deltaTime;
    if (stageTimerRemaining <= 0) {
      gameState = "playing";
    }
  } else if (stateAtFrameStart === "stageClear") {
    stageTimerRemaining -= deltaTime;
    if (stageTimerRemaining <= 0) {
      startNextStage();
    }
  }

  const roadHeight = canvas.height / 8;
  const destinationX = (canvas.width - destinationSize) / 2;
  const destinationY = (roadHeight - destinationSize) / 2;
  const initialPlayerX = (canvas.width - playerWidth) / 2;
  const initialPlayerY = (canvas.height - roadHeight) + (roadHeight - playerHeight) / 2;
  let playerX = initialPlayerX + playerOffsetX;
  let playerY = initialPlayerY + playerOffsetY;

  // 플레이 중일 때만 플레이어와 장애물을 움직이고 충돌을 확인합니다.
  if (stateAtFrameStart === "playing") {
    const horizontalDirection =
      (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
    const verticalDirection =
      (keys.ArrowDown || keys.KeyS ? 1 : 0) - (keys.ArrowUp || keys.KeyW ? 1 : 0);
    updatePlayerRotation(horizontalDirection, verticalDirection, deltaTime);
    const playerBounds = getPlayerBounds(playerRotation);
    const playerCenterX = playerX + playerWidth / 2;
    const playerCenterY = playerY + playerHeight / 2;
    playerX = Math.max(
      playerBounds.width / 2 - playerWidth / 2,
      Math.min(
        canvas.width - playerBounds.width / 2 - playerWidth / 2,
        playerCenterX + horizontalDirection * playerSpeed * deltaTime - playerWidth / 2,
      ),
    );
    playerY = Math.max(
      playerBounds.height / 2 - playerHeight / 2,
      Math.min(
        canvas.height - playerBounds.height / 2 - playerHeight / 2,
        playerCenterY + verticalDirection * playerSpeed * deltaTime - playerHeight / 2,
      ),
    );
    playerOffsetX = playerX - initialPlayerX;
    playerOffsetY = playerY - initialPlayerY;

    obstacles.forEach((obstacle) => {
      if (!obstacle.active) {
        return;
      }
      obstacle.x -= obstacle.speed;
      if (obstacle.x + obstacleWidth <= 0) {
        obstacle.active = false;
      }
    });
    tryRespawnObstacles();

    // 플레이어와 장애물의 사각형이 겹치는지 확인합니다.
    const playerHitbox = {
      x: playerX + playerWidth / 2 - playerBounds.width / 2,
      y: playerY + playerHeight / 2 - playerBounds.height / 2,
      width: playerBounds.width,
      height: playerBounds.height,
    };
    const isColliding = obstacles.some(
      (obstacle) =>
        obstacle.active &&
        checkCollision(playerHitbox, {
          x: obstacle.x,
          y: (obstacle.lane - 0.5) * roadHeight - obstacleHeight / 2,
          width: obstacleWidth,
          height: obstacleHeight,
        }),
    );
    if (isColliding && !wasColliding) {
      console.log("충돌!");
      playHitSound();
      lives -= 1;
      playerOffsetX = 0;
      playerOffsetY = 0;
      playerX = initialPlayerX;
      playerY = initialPlayerY;
      targetPlayerRotation = 0;
      if (lives === 0) {
        gameState = "gameover";
      }
    }
    wasColliding = isColliding;

    if (
      gameState === "playing" &&
      checkCollision(playerHitbox, {
        x: destinationX,
        y: destinationY,
        width: destinationSize,
        height: destinationSize,
      })
    ) {
      gameState = "stageClear";
      stageTimerRemaining = stageClearDuration;
      clearKeys();
    }
  }

  return { roadHeight, destinationX, destinationY, playerX, playerY, playerRotation };
}

function drawCenteredText(context, text, y, font) {
  context.fillStyle = "white";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = font;
  context.fillText(text, canvas.width / 2, y);
}

function drawStageOverlay() {
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const bannerText =
    gameState === "stageStart"
      ? `Stage ${currentStage}`
      : gameState === "stageClear"
        ? "Stage Clear"
        : "Paused";
  drawCenteredText(ctx, bannerText, canvas.height / 2, "bold 48px sans-serif");
  ctx.textAlign = "start";
  ctx.textBaseline = "alphabetic";
}

function drawGameOverOverlay() {
  ctx.fillStyle = "rgba(255, 0, 0, 0.18)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  drawCenteredText(ctx, "GAME OVER", canvas.height / 2 - 20, "bold 48px sans-serif");
  drawCenteredText(ctx, "R 키를 눌러 다시 시작", canvas.height / 2 + 28, "20px sans-serif");
  ctx.textAlign = "start";
  ctx.textBaseline = "alphabetic";
}

function drawGameScene({
  roadHeight,
  destinationX,
  destinationY,
  playerX,
  playerY,
  playerRotation,
}) {
  drawBackground(ctx, canvas);

  // 화면 왼쪽 위에 남은 목숨을 흰 글씨로 표시합니다.
  ctx.fillStyle = "white";
  ctx.font = livesFont;
  ctx.fillText(`남은 목숨 : ${lives}`, livesTextX, livesTextY);

  ctx.fillStyle = "white";
  ctx.font = "12px sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(`${isMuted ? "음소거" : "소리 켬"} (M)`, canvas.width - 12, 18);
  ctx.textAlign = "start";

  if (showDebug) {
    ctx.fillStyle = "white";
    ctx.font = "14px sans-serif";
    ctx.fillText(
      `플레이어 X: ${playerX.toFixed(1)}, Y: ${playerY.toFixed(1)}`,
      livesTextX,
      livesTextY + 22,
    );
    ctx.fillText(`적 수: ${obstacles.length}`, livesTextX, livesTextY + 42);
  }

  // 화면 아래 가운데에 파란색 플레이어 자동차를 그립니다.
  ctx.save();
  ctx.translate(playerX + playerWidth / 2, playerY + playerHeight / 2);
  ctx.rotate(playerRotation);
  if (carBlueImageLoaded) {
    ctx.drawImage(
      carBlueImage,
      -playerWidth / 2,
      -playerHeight / 2,
      playerWidth,
      playerHeight,
    );
  } else {
    ctx.fillStyle = "yellow";
    ctx.fillRect(-playerWidth / 2, -playerHeight / 2, playerWidth, playerHeight);
  }
  ctx.restore();
  if (showHitbox) {
    const playerBounds = getPlayerBounds(playerRotation);
    ctx.strokeStyle = "red";
    ctx.lineWidth = 2;
    ctx.strokeRect(
      playerX + playerWidth / 2 - playerBounds.width / 2,
      playerY + playerHeight / 2 - playerBounds.height / 2,
      playerBounds.width,
      playerBounds.height,
    );
  }

  // 화면 위 가운데에 도착 깃발을 그립니다.
  if (flagImageLoaded) {
    ctx.drawImage(flagImage, destinationX, destinationY, destinationSize, destinationSize);
  }

  // 각 레인에서 현재 활성화된 차량만 그립니다.
  ctx.fillStyle = "red";
  obstacles.forEach((obstacle) => {
    if (!obstacle.active) {
      return;
    }
    const obstacleY = (obstacle.lane - 0.5) * roadHeight - obstacleHeight / 2;
    if (carRedImageLoaded) {
      ctx.save();
      ctx.translate(
        obstacle.x + obstacleWidth / 2,
        obstacleY + obstacleHeight / 2,
      );
      ctx.rotate(-Math.PI / 2);
      ctx.drawImage(
        carRedImage,
        -obstacleHeight / 2,
        -obstacleWidth / 2,
        obstacleHeight,
        obstacleWidth,
      );
      ctx.restore();
    } else {
      ctx.fillRect(obstacle.x, obstacleY, obstacleWidth, obstacleHeight);
    }
    if (showHitbox) {
      ctx.strokeStyle = "red";
      ctx.lineWidth = 2;
      ctx.strokeRect(obstacle.x, obstacleY, obstacleWidth, obstacleHeight);
    }
  });

  if (
    gameState === "stageStart" ||
    gameState === "stageClear" ||
    gameState === "paused"
  ) {
    drawStageOverlay();
  }

  // 게임 오버 상태에서도 화면은 계속 그리되 게임 오버 안내를 표시합니다.
  if (gameState === "gameover") {
    drawGameOverOverlay();
  }
}

function drawScene(deltaTime) {
  const scene = updateGame(deltaTime);
  drawGameScene(scene);
}

function drawLobby() {
  drawBackground(lobbyCtx, lobbyCanvas);

  if (lobbyTitleImage.complete && lobbyTitleImage.naturalWidth > 0) {
    const maxWidth = lobbyCanvas.width * 0.7;
    const maxHeight = lobbyCanvas.height * 0.5;
    const scale = Math.min(
      maxWidth / lobbyTitleImage.naturalWidth,
      maxHeight / lobbyTitleImage.naturalHeight,
    );
    const titleWidth = lobbyTitleImage.naturalWidth * scale;
    const titleHeight = lobbyTitleImage.naturalHeight * scale;
    const titleX = (lobbyCanvas.width - titleWidth) / 2;
    const drawY = lobbyCanvas.height * 0.45 - titleHeight / 2;
    lobbyCtx.drawImage(lobbyTitleImage, titleX, drawY, titleWidth, titleHeight);
  }
}

lobbyTitleImage.addEventListener("load", drawLobby);
drawLobby();
startButton.addEventListener("click", () => {
  lobbyScreen.style.display = "none";
  gameScreen.style.display = "block";
  resetGame();
});

function animate(frameTime) {
  // 프레임 간격을 제한해 탭 전환 후에도 플레이어가 갑자기 튀지 않게 합니다.
  const deltaTime =
    previousFrameTime === 0
      ? 0
      : Math.min((frameTime - previousFrameTime) / 1000, maxFrameTime);
  previousFrameTime = frameTime;

  drawScene(deltaTime);
  requestAnimationFrame(animate);
}

requestAnimationFrame(animate);
