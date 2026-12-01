import { createRobotState, executeCommand, isAtGoal } from "./game.js";

const COMMANDS = {
  forward: { label: "Move forward", icon: "↑" },
  turnLeft: { label: "Turn left", icon: "↶" },
  turnRight: { label: "Turn right", icon: "↷" },
  pickUp: { label: "Pick up", icon: "+" },
  dropItem: { label: "Drop item", icon: "↓" },
  useItem: { label: "Use item", icon: "⚿" },
  peer: { label: "Peer until a wall", icon: "✳" },
  sense: { label: "See adjacent squares", icon: "⊞" },
  flare: { label: "Sense nearby", icon: "◎" }
};
const COMMAND_DELAY_MS = 450;
const RUN_START_DELAY_MS = 100;
const DRAG_THRESHOLD_PX = 8;
const SUPPRESS_CLICK_DELAY_MS = 0;
const DIRECTION_ROTATIONS = { north: 0, east: 90, south: 180, west: 270 };

const boardElement = document.querySelector("#game-board");
const boardSizeElement = document.querySelector("#board-size");
const inventoryCountElement = document.querySelector("#inventory-count");
const inventorySlotsElement = document.querySelector("#inventory-slots");
const missionTitleElement = document.querySelector("#mission-title");
const missionDescriptionElement = document.querySelector("#mission-description");
const commandPickerElement = document.querySelector("#command-picker");
const programListElement = document.querySelector("#program-list");
const programDropAreaElement = document.querySelector("#program-drop-area");
const emptyProgramElement = document.querySelector("#empty-program");
const removeDropzoneElement = document.querySelector("#remove-dropzone");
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
let executionStopped = false;
let dragSession;
let suppressClickCommand;

function setStatus(message, state = "neutral") {
  statusElement.textContent = message;
  statusElement.dataset.state = state;
}

function positionKey(x, y) {
  return `${x},${y}`;
}

function indexWorldEntries(entries) {
  return new Map(entries.map((entry) => [positionKey(entry.x, entry.y), entry]));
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

  const wallPositions = new Set(world.walls.map(({ x, y }) => positionKey(x, y)));
  const hazardPositions = indexWorldEntries(world.hazards);
  const itemPositions = indexWorldEntries(robot.items);
  const lockPositions = indexWorldEntries(world.locks);
  for (let y = 0; y < world.height; y += 1) {
    const row = document.createElement("div");
    row.className = "board-row";
    row.setAttribute("role", "row");
    for (let x = 0; x < world.width; x += 1) {
      const isRobot = robot.x === x && robot.y === y;
      const position = positionKey(x, y);
      const isVisible = !world.blind || robot.discoveredSquares.includes(position);
      const isGoal = isVisible && world.goal.x === x && world.goal.y === y;
      const isStart = isVisible && world.start.x === x && world.start.y === y;
      const isWall = isVisible && wallPositions.has(position);
      const isHazard = isVisible && hazardPositions.has(position);
      const item = isVisible ? itemPositions.get(position) : undefined;
      const lock = isVisible ? lockPositions.get(position) : undefined;
      const isLocked = lock && !robot.openLocks.includes(lock.id);
      const labels = [];
      if (!isVisible) labels.push("Unexplored square");
      else {
        if (isStart) labels.push("Start");
        if (isRobot) labels.push("Robot");
        if (isGoal) labels.push("Goal");
        if (isWall) labels.push("Wall");
        if (isHazard) labels.push("Puddle");
        if (item) labels.push(item.name);
        if (isLocked) labels.push("Locked");
      }
      const cell = createCell(labels.length ? labels.join(", ") : "Empty square", [
        !isVisible && "cell-hidden",
        isStart && "cell-start",
        isGoal && "cell-goal",
        isWall && "cell-wall",
        isHazard && "cell-hazard",
        item && "cell-item",
        isLocked && "cell-lock",
        isRobot && "cell-robot"
      ].filter(Boolean).join(" "));

      if (isRobot) {
        const robotIcon = document.createElement("span");
        robotIcon.className = "robot";
        robotIcon.setAttribute("aria-hidden", "true");
        robotIcon.textContent = "▲";
        robotIcon.style.transform = `rotate(${DIRECTION_ROTATIONS[robot.direction]}deg)`;
        cell.append(robotIcon);
      } else if (isWall) {
        const wallIcon = document.createElement("span");
        wallIcon.className = "wall-icon";
        wallIcon.setAttribute("aria-hidden", "true");
        wallIcon.textContent = "▧";
        cell.append(wallIcon);
      } else if (item) {
        appendCellIcon(cell, "key-icon", "⚿");
      } else if (isLocked) {
        appendCellIcon(cell, "lock-icon", "▣");
      } else if (isHazard) {
        appendCellIcon(cell, "hazard-icon", "≈");
      } else if (isGoal) {
        appendCellIcon(cell, "goal-icon", "◆");
      }

      row.append(cell);
    }
    boardElement.append(row);
  }
  renderInventory();
}

function appendCellIcon(cell, className, text) {
  const icon = document.createElement("span");
  icon.className = className;
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = text;
  cell.append(icon);
}

function renderInventory() {
  inventorySlotsElement.replaceChildren();
  inventoryCountElement.textContent = `${robot.inventory.length}/${world.inventorySlots} slots`;
  for (let index = 0; index < world.inventorySlots; index += 1) {
    const item = robot.inventory[index];
    const slot = document.createElement("span");
    slot.className = `inventory-slot${item ? " inventory-slot-filled" : ""}`;
    slot.setAttribute("role", "listitem");
    slot.textContent = item ? `⚿ ${item.name}` : "Empty";
    inventorySlotsElement.append(slot);
  }
}

function renderProgram() {
  programListElement.replaceChildren();
  program.forEach((command, index) => {
    const item = document.createElement("li");
    item.className = "program-item";
    item.dataset.index = index;

    const dragHandle = document.createElement("span");
    dragHandle.className = "drag-handle program-drag-handle";
    dragHandle.dataset.dragHandle = "";
    dragHandle.title = "Drag to reorder";
    dragHandle.setAttribute("aria-hidden", "true");
    dragHandle.textContent = "⠿";

    const icon = document.createElement("span");
    icon.className = "program-item-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = COMMANDS[command].icon;

    const label = document.createElement("span");
    label.className = "program-item-label";
    label.textContent = getCommandLabel(command);
    item.append(dragHandle, icon, label);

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
  removeDropzoneElement.hidden = program.length === 0;
  stepCounterElement.textContent = `${program.length} ${program.length === 1 ? "step" : "steps"}`;
  clearButton.disabled = isRunning || program.length === 0;
  updateControlState();
}

function getCommandLabel(command) {
  if (command === "flare") return `See ${world.sensors.flare} squares`;
  return COMMANDS[command].label;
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
  stepButton.disabled = isRunning || executionStopped || currentStep >= program.length
    || isAtGoal(robot, world.goal);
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
  insertCommand(command, program.length);
}

function insertCommand(command, index) {
  if (isRunning) return;
  if (executionStopped || currentStep > 0) resetRobot();
  program.splice(Math.max(0, Math.min(index, program.length)), 0, command);
  renderProgram();
  setStatus("Command added. Arrange your steps, then run the program.");
}

function resetExecution() {
  robot = createRobotState(world);
  currentStep = 0;
  executionStopped = false;
}

function resetRobot() {
  resetExecution();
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
  executionStopped = result.stopped;
  updateBoardAndControls();

  if (result.stopped) {
    setStatus(`Step ${currentStep}: ${result.message}`, "error");
    return false;
  }
  if (isAtGoal(robot, world.goal)) {
    setStatus(`Goal reached in ${currentStep} ${currentStep === 1 ? "step" : "steps"}!`, "success");
    return false;
  }
  if (currentStep === program.length) {
    setStatus(result.message
      ? `${result.message} Program finished before reaching the goal.`
      : "Program finished. The robot has not reached the goal yet.", "error");
    return false;
  }

  setStatus(result.message || `Step ${currentStep} of ${program.length} complete.`);
  return true;
}

function runProgram() {
  if (isRunning || program.length === 0) return;
  if (executionStopped || currentStep >= program.length || isAtGoal(robot, world.goal)) {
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
    window.setTimeout(runNextStep, COMMAND_DELAY_MS);
  };

  window.setTimeout(runNextStep, RUN_START_DELAY_MS);
}

function handleProgramAction(event) {
  const button = event.target.closest("button[data-action]");
  if (!button || isRunning) return;

  const index = Number(button.dataset.index);
  const action = button.dataset.action;
  if (action === "remove") {
    program.splice(index, 1);
    resetExecution();
    setStatus("Command removed. The robot has been reset.");
  } else {
    const targetIndex = action === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= program.length) return;
    [program[index], program[targetIndex]] = [program[targetIndex], program[index]];
    resetExecution();
    setStatus("Program order changed. The robot has been reset.");
  }
  renderBoard();
  renderProgram();
}

function handleDragPointerDown(event) {
  const handle = event.target.closest("[data-drag-handle]");
  if (!handle || isRunning || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) {
    return;
  }

  const paletteCommand = handle.closest("[data-add-command]");
  const programItem = handle.closest(".program-item");
  if (!paletteCommand && !programItem) return;

  dragSession = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    x: event.clientX,
    y: event.clientY,
    origin: paletteCommand ? "palette" : "program",
    command: paletteCommand ? paletteCommand.dataset.addCommand : program[Number(programItem.dataset.index)],
    index: programItem ? Number(programItem.dataset.index) : -1,
    element: paletteCommand || programItem,
    started: false,
    dropTarget: null,
    ghost: null
  };
}

function getDragDropTarget(event, session) {
  const target = document.elementFromPoint(event.clientX, event.clientY);
  if (!target) return null;

  const removeZone = target.closest("#remove-dropzone");
  const commandPicker = target.closest("#command-picker");
  if (session.origin === "program" && (removeZone || commandPicker)) {
    return { type: "remove", element: removeZone || commandPicker };
  }

  const dropArea = target.closest("#program-drop-area");
  if (!dropArea) return null;

  const item = target.closest(".program-item");
  if (!item) return { type: "program", index: program.length };

  const itemIndex = Number(item.dataset.index);
  const bounds = item.getBoundingClientRect();
  const after = event.clientY >= bounds.top + bounds.height / 2;
  return {
    type: "program",
    index: itemIndex + (after ? 1 : 0),
    item,
    position: after ? "after" : "before"
  };
}

function clearDragHighlights() {
  programDropAreaElement.classList.remove("drop-target");
  commandPickerElement.classList.remove("drop-target");
  removeDropzoneElement.classList.remove("drop-target");
  programListElement.querySelectorAll(".drop-before, .drop-after").forEach((item) => {
    item.classList.remove("drop-before", "drop-after");
  });
}

function updateDragDropTarget(event, session) {
  clearDragHighlights();
  session.dropTarget = getDragDropTarget(event, session);
  if (!session.dropTarget) return;

  if (session.dropTarget.type === "remove") {
    session.dropTarget.element.classList.add("drop-target");
  } else {
    programDropAreaElement.classList.add("drop-target");
    if (session.dropTarget.item) {
      session.dropTarget.item.classList.add(`drop-${session.dropTarget.position}`);
    }
  }
}

function handleDragPointerMove(event) {
  const session = dragSession;
  if (!session || event.pointerId !== session.pointerId) return;

  session.x = event.clientX;
  session.y = event.clientY;
  if (!session.started) {
    const distance = Math.hypot(session.x - session.startX, session.y - session.startY);
    if (distance < DRAG_THRESHOLD_PX) return;

    session.started = true;
    session.element.classList.add("dragging");
    session.ghost = document.createElement("div");
    session.ghost.className = "drag-preview";
    session.ghost.textContent = COMMANDS[session.command].label;
    document.body.append(session.ghost);
  }

  event.preventDefault();
  session.ghost.style.transform = `translate(${session.x + 12}px, ${session.y + 12}px)`;
  updateDragDropTarget(event, session);
}

function finishDrag(event, cancelled = false) {
  const session = dragSession;
  if (!session || event.pointerId !== session.pointerId) return;

  if (session.started && !cancelled) {
    updateDragDropTarget(event, session);
    applyDragDrop(session);
    if (session.origin === "palette") {
      suppressClickCommand = session.command;
      window.setTimeout(() => {
        suppressClickCommand = null;
      }, SUPPRESS_CLICK_DELAY_MS);
    }
  }

  session.element.classList.remove("dragging");
  if (session.ghost) session.ghost.remove();
  clearDragHighlights();
  dragSession = null;
}

function applyDragDrop(session) {
  const target = session.dropTarget;
  if (!target) return;

  if (target.type === "remove") {
    if (session.origin !== "program") return;
    program.splice(session.index, 1);
    resetRobot();
    setStatus("Command removed from the program.");
    return;
  }

  if (session.origin === "palette") {
    insertCommand(session.command, target.index);
    return;
  }

  const [command] = program.splice(session.index, 1);
  const destination = target.index > session.index ? target.index - 1 : target.index;
  if (destination === session.index) {
    program.splice(session.index, 0, command);
    return;
  }
  program.splice(destination, 0, command);
  resetRobot();
  setStatus("Program order changed. The robot has been reset.");
}

function suppressDraggedCommandClick(event) {
  if (!suppressClickCommand) return;
  const commandButton = event.target.closest("[data-add-command]");
  if (commandButton?.dataset.addCommand === suppressClickCommand) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  suppressClickCommand = null;
}

function validateWorld(data) {
  if (!data || typeof data !== "object") {
    throw new Error("The mission file must contain a world object.");
  }
  if (data.hazards === undefined) data.hazards = [];
  if (data.items === undefined) data.items = [];
  if (data.locks === undefined) data.locks = [];
  if (data.inventorySlots === undefined) data.inventorySlots = 1;
  if (data.blind === undefined) data.blind = false;
  if (data.sensors === undefined) data.sensors = {};

  const validDirection = ["north", "east", "south", "west"].includes(data.start?.direction);
  const isInBounds = (point) => Number.isInteger(point?.x) && Number.isInteger(point?.y)
    && point.x >= 0 && point.x < data.width && point.y >= 0 && point.y < data.height;
  if (!Number.isInteger(data.width) || !Number.isInteger(data.height) || data.width < 1
      || data.height < 1 || !isInBounds(data.start) || !validDirection || !isInBounds(data.goal)
      || !Array.isArray(data.walls) || !Array.isArray(data.hazards)
      || !Array.isArray(data.items) || !Array.isArray(data.locks)
      || !Number.isInteger(data.inventorySlots) || data.inventorySlots < 1
      || typeof data.blind !== "boolean" || !data.sensors || typeof data.sensors !== "object"
      || Array.isArray(data.sensors)
      || (data.sensors.peer !== undefined && typeof data.sensors.peer !== "boolean")
      || (data.sensors.sense !== undefined && typeof data.sensors.sense !== "boolean")
      || (data.sensors.flare !== undefined
        && (!Number.isInteger(data.sensors.flare) || data.sensors.flare < 1))) {
    throw new Error("The mission file has an invalid world definition.");
  }
  if (data.walls.some((wall) => !isInBounds(wall))
      || data.hazards.some((hazard) => !isInBounds(hazard))
      || data.items.some((item) => !isInBounds(item) || typeof item.id !== "string"
        || typeof item.name !== "string" || item.type !== "key" || typeof item.keyId !== "string")
      || data.locks.some((lock) => !isInBounds(lock) || typeof lock.id !== "string"
        || typeof lock.keyId !== "string")) {
    throw new Error("The mission file contains an invalid tile, item, or lock.");
  }
  const ids = [...data.items, ...data.locks].map((entry) => entry.id);
  if (new Set(ids).size !== ids.length) {
    throw new Error("Every mission item and lock must have a unique id.");
  }
  const wallPositions = new Set(data.walls.map(({ x, y }) => `${x},${y}`));
  if (data.hazards.some(({ x, y }) => wallPositions.has(`${x},${y}`))
      || data.items.some(({ x, y }) => wallPositions.has(`${x},${y}`))
      || data.locks.some(({ x, y }) => wallPositions.has(`${x},${y}`))) {
    throw new Error("Walls cannot overlap puddles, items, or locks.");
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
  const visionModeElement = document.querySelector("#vision-mode");
  visionModeElement.hidden = !world.blind;
  visionModeElement.textContent = world.blind ? "Blind level" : "";
  document.title = `Gridbound — ${world.title}`;

  document.querySelectorAll("[data-add-command]").forEach((button) => {
    const command = button.dataset.addCommand;
    if (command === "peer") button.hidden = !world.sensors.peer;
    if (command === "sense") button.hidden = !world.sensors.sense;
    if (command === "flare") {
      button.hidden = !Number.isInteger(world.sensors.flare) || world.sensors.flare < 1;
      const label = button.querySelector("[data-command-label]");
      if (label) label.textContent = `Sense ${world.sensors.flare} squares`;
    }
    button.addEventListener("click", () => addCommand(button.dataset.addCommand));
  });
  document.addEventListener("pointerdown", handleDragPointerDown);
  document.addEventListener("pointermove", handleDragPointerMove);
  document.addEventListener("pointerup", finishDrag);
  document.addEventListener("pointercancel", (event) => finishDrag(event, true));
  document.addEventListener("click", suppressDraggedCommandClick, true);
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
