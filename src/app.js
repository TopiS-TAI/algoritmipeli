import { createRobotState, executeCommand, isAtGoal } from "./game.js";

const COMMANDS = {
  forward: { label: "Move forward", icon: "↑" },
  turnLeft: { label: "Turn left", icon: "↶" },
  turnRight: { label: "Turn right", icon: "↷" }
};
const COMMAND_DELAY_MS = 450;

const boardElement = document.querySelector("#game-board");
const boardSizeElement = document.querySelector("#board-size");
const missionTitleElement = document.querySelector("#mission-title");
const missionDescriptionElement = document.querySelector("#mission-description");
const programListElement = document.querySelector("#program-list");
const emptyProgramElement = document.querySelector("#empty-program");
const stepCounterElement = document.querySelector("#step-counter");
const statusElement = document.querySelector("#game-status");
const runButton = document.querySelector("#run-button");
const stepButton = document.querySelector("#step-button");
const resetButton = document.querySelector("#reset-button");
const clearButton = document.querySelector("#clear-program");
const loadErrorElement = document.querySelector("#load-error");

let world;
let robot;
let program = [];
let currentStep = 0;
let isRunning = false;
let runTimer;

function setStatus(message, state = "neutral") {
  statusElement.textContent = message;
  statusElement.dataset.state = state;
}

function createCell(label, className = "") {
  const cell = document.createElement("div");
  cell.className = `cell ${className}`.trim();
  cell.setAttribute("role", "gridcell");
  cell.setAttribute("aria-label", label);
  return cell;
}

function renderBoard() {
  boardElement.replaceChildren();
  boardElement.style.setProperty("--columns", world.width);
  boardElement.setAttribute("aria-rowcount", world.height);
  boardElement.setAttribute("aria-colcount", world.width);

  const wallPositions = new Set(world.walls.map(({ x, y }) => `${x},${y}`));
  for (let y = 0; y < world.height; y += 1) {
    const row = document.createElement("div");
    row.className = "board-row";
    row.setAttribute("role", "row");
    for (let x = 0; x < world.width; x += 1) {
      const isRobot = robot.x === x && robot.y === y;
      const isGoal = world.goal.x === x && world.goal.y === y;
      const isStart = world.start.x === x && world.start.y === y;
      const isWall = wallPositions.has(`${x},${y}`);
      const labels = [];
      if (isStart) labels.push("Start");
      if (isRobot) labels.push("Robot");
      if (isGoal) labels.push("Goal");
      if (isWall) labels.push("Wall");
      const cell = createCell(labels.length ? labels.join(", ") : "Empty square", [
        isStart && "cell-start",
        isGoal && "cell-goal",
        isWall && "cell-wall",
        isRobot && "cell-robot"
      ].filter(Boolean).join(" "));

      if (isRobot) {
        const robotIcon = document.createElement("span");
        robotIcon.className = "robot";
        robotIcon.setAttribute("aria-hidden", "true");
        robotIcon.textContent = "▲";
        const rotation = { north: 0, east: 90, south: 180, west: 270 }[robot.direction];
        robotIcon.style.transform = `rotate(${rotation}deg)`;
        cell.append(robotIcon);
      } else if (isGoal) {
        const goalIcon = document.createElement("span");
        goalIcon.className = "goal-icon";
        goalIcon.setAttribute("aria-hidden", "true");
        goalIcon.textContent = "◆";
        cell.append(goalIcon);
      } else if (isWall) {
        const wallIcon = document.createElement("span");
        wallIcon.className = "wall-icon";
        wallIcon.setAttribute("aria-hidden", "true");
        wallIcon.textContent = "▧";
        cell.append(wallIcon);
      }

      row.append(cell);
    }
    boardElement.append(row);
  }
}

function renderProgram() {
  programListElement.replaceChildren();
  program.forEach((command, index) => {
    const item = document.createElement("li");
    item.className = "program-item";

    const icon = document.createElement("span");
    icon.className = "program-item-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = COMMANDS[command].icon;

    const label = document.createElement("span");
    label.className = "program-item-label";
    label.textContent = COMMANDS[command].label;
    item.append(icon, label);

    const moveUpButton = createItemButton("↑", "Move command up", index, "up");
    moveUpButton.disabled = isRunning || index === 0;
    item.append(moveUpButton);

    const moveDownButton = createItemButton("↓", "Move command down", index, "down");
    moveDownButton.disabled = isRunning || index === program.length - 1;
    item.append(moveDownButton);

    const removeButton = createItemButton("×", "Remove command", index, "remove");
    removeButton.classList.add("item-remove");
    removeButton.disabled = isRunning;
    item.append(removeButton);
    programListElement.append(item);
  });

  emptyProgramElement.classList.toggle("visible", program.length === 0);
  stepCounterElement.textContent = `${program.length} ${program.length === 1 ? "step" : "steps"}`;
  clearButton.disabled = isRunning || program.length === 0;
  updateControlState();
}

function createItemButton(text, label, index, action) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `item-action${action === "remove" ? " item-remove" : ""}`;
  button.textContent = text;
  button.setAttribute("aria-label", `${label}, step ${index + 1}`);
  button.dataset.action = action;
  button.dataset.index = index;
  return button;
}

function updateControlState() {
  runButton.disabled = isRunning || program.length === 0;
  stepButton.disabled = isRunning || currentStep >= program.length || isAtGoal(robot, world.goal);
  resetButton.disabled = isRunning || (currentStep === 0 && robot.x === world.start.x
    && robot.y === world.start.y && robot.direction === world.start.direction);
  document.querySelectorAll("[data-add-command]").forEach((button) => {
    button.disabled = isRunning;
  });
}

function updateBoardAndControls() {
  renderBoard();
  updateControlState();
}

function addCommand(command) {
  if (isRunning) return;
  program.push(command);
  renderProgram();
  setStatus("Command added. Arrange your steps, then run the program.");
}

function resetRobot() {
  robot = createRobotState(world);
  currentStep = 0;
  renderBoard();
  renderProgram();
  setStatus("Robot reset. Your program is ready to run.");
}

function applyNextCommand() {
  if (currentStep >= program.length || isAtGoal(robot, world.goal)) {
    return false;
  }

  const command = program[currentStep];
  const result = executeCommand(robot, command, world);
  robot = result.robot;
  currentStep += 1;
  updateBoardAndControls();

  if (result.blocked) {
    setStatus(`Step ${currentStep}: the robot is blocked. Try a different route.`, "error");
    return false;
  }
  if (isAtGoal(robot, world.goal)) {
    setStatus(`Goal reached in ${currentStep} ${currentStep === 1 ? "step" : "steps"}!`, "success");
    return false;
  }
  if (currentStep === program.length) {
    setStatus("Program finished. The robot has not reached the goal yet.", "error");
    return false;
  }

  setStatus(`Step ${currentStep} of ${program.length} complete.`);
  return true;
}

function runProgram() {
  if (isRunning || program.length === 0) return;
  if (currentStep >= program.length || isAtGoal(robot, world.goal)) {
    resetRobot();
  }

  isRunning = true;
  renderProgram();
  setStatus("Running your program…");

  const runNextStep = () => {
    const shouldContinue = applyNextCommand();
    if (!shouldContinue) {
      isRunning = false;
      renderProgram();
      return;
    }
    runTimer = window.setTimeout(runNextStep, COMMAND_DELAY_MS);
  };

  runTimer = window.setTimeout(runNextStep, 100);
}

function handleProgramAction(event) {
  const button = event.target.closest("button[data-action]");
  if (!button || isRunning) return;

  const index = Number(button.dataset.index);
  const action = button.dataset.action;
  if (action === "remove") {
    program.splice(index, 1);
    currentStep = 0;
    robot = createRobotState(world);
    setStatus("Command removed. The robot has been reset.");
  } else {
    const targetIndex = action === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= program.length) return;
    [program[index], program[targetIndex]] = [program[targetIndex], program[index]];
    currentStep = 0;
    robot = createRobotState(world);
    setStatus("Program order changed. The robot has been reset.");
  }
  renderBoard();
  renderProgram();
}

function validateWorld(data) {
  const validDirection = ["north", "east", "south", "west"].includes(data.start?.direction);
  const isInBounds = (point) => Number.isInteger(point?.x) && Number.isInteger(point?.y)
    && point.x >= 0 && point.x < data.width && point.y >= 0 && point.y < data.height;
  if (!Number.isInteger(data.width) || !Number.isInteger(data.height) || data.width < 1
      || data.height < 1 || !isInBounds(data.start) || !validDirection || !isInBounds(data.goal)
      || !Array.isArray(data.walls)) {
    throw new Error("The mission file has an invalid world definition.");
  }
  if (data.walls.some((wall) => !isInBounds(wall))) {
    throw new Error("The mission file contains a wall outside the game board.");
  }
  return data;
}

async function start() {
  const response = await fetch("./world.json");
  if (!response.ok) {
    throw new Error(`Could not load the mission (HTTP ${response.status}).`);
  }
  world = validateWorld(await response.json());
  robot = createRobotState(world);

  missionTitleElement.textContent = world.title;
  missionDescriptionElement.textContent = world.description;
  boardSizeElement.textContent = `${world.width} × ${world.height}`;
  document.title = `Gridbound — ${world.title}`;

  document.querySelectorAll("[data-add-command]").forEach((button) => {
    button.addEventListener("click", () => addCommand(button.dataset.addCommand));
  });
  programListElement.addEventListener("click", handleProgramAction);
  clearButton.addEventListener("click", () => {
    if (isRunning) return;
    program = [];
    resetRobot();
    setStatus("Program cleared. Add a command to get started.");
  });
  runButton.addEventListener("click", runProgram);
  stepButton.addEventListener("click", () => {
    if (isRunning) return;
    if (currentStep >= program.length || isAtGoal(robot, world.goal)) resetRobot();
    applyNextCommand();
  });
  resetButton.addEventListener("click", resetRobot);

  renderBoard();
  renderProgram();
}

start().catch((error) => {
  console.error("Unable to start the robot mission:", error);
  loadErrorElement.textContent = `${error.message} Start this prototype from a local web server and try again.`;
  loadErrorElement.hidden = false;
});
