const DIRECTIONS = ["north", "east", "south", "west"];
const DELTAS = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 }
};

function stop(robot, message) {
  return { robot, stopped: true, message };
}

export function createRobotState(world) {
  return {
    ...world.start,
    inventory: [],
    items: world.items.map((item) => ({ ...item })),
    openLocks: []
  };
}

export function isAtGoal(robot, goal) {
  return robot.x === goal.x && robot.y === goal.y;
}

export function executeCommand(robot, command, world) {
  const nextRobot = {
    ...robot,
    inventory: [...robot.inventory],
    items: robot.items.map((item) => ({ ...item })),
    openLocks: [...robot.openLocks]
  };

  if (command === "turnLeft" || command === "turnRight") {
    const turn = command === "turnLeft" ? -1 : 1;
    const directionIndex = DIRECTIONS.indexOf(robot.direction);
    nextRobot.direction = DIRECTIONS[(directionIndex + turn + DIRECTIONS.length) % DIRECTIONS.length];
    return { robot: nextRobot, stopped: false, message: "" };
  }

  if (command === "forward") {
    const delta = DELTAS[robot.direction];
    const nextX = robot.x + delta.x;
    const nextY = robot.y + delta.y;
    const isOutsideWorld = nextX < 0 || nextX >= world.width || nextY < 0 || nextY >= world.height;
    const hitsWall = world.walls.some((wall) => wall.x === nextX && wall.y === nextY);
    const lockedSquare = world.locks.find((lock) =>
      lock.x === nextX && lock.y === nextY && !nextRobot.openLocks.includes(lock.id));

    if (isOutsideWorld || hitsWall || lockedSquare) {
      return stop(nextRobot, "The robot is blocked. Try a different route or unlock the square.");
    }

    nextRobot.x = nextX;
    nextRobot.y = nextY;
    const enteredHazard = world.hazards.some((hazard) => hazard.x === nextX && hazard.y === nextY);
    if (enteredHazard) {
      return stop(nextRobot, "The robot stepped into a puddle. Execution stopped.");
    }
    return { robot: nextRobot, stopped: false, message: "" };
  }

  if (command === "pickUp") {
    const itemIndex = nextRobot.items.findIndex((item) => item.x === robot.x && item.y === robot.y);
    if (itemIndex === -1) return stop(nextRobot, "There is no item here to pick up.");
    if (nextRobot.inventory.length >= world.inventorySlots) {
      return stop(nextRobot, "The robot's inventory is full.");
    }
    nextRobot.inventory.push(nextRobot.items.splice(itemIndex, 1)[0]);
    return { robot: nextRobot, stopped: false, message: "" };
  }

  if (command === "dropItem") {
    if (nextRobot.inventory.length === 0) {
      return stop(nextRobot, "There is no item to drop.");
    }
    if (nextRobot.items.some((item) => item.x === robot.x && item.y === robot.y)) {
      return stop(nextRobot, "There is already an item on this square.");
    }
    const item = nextRobot.inventory.pop();
    nextRobot.items.push({ ...item, x: robot.x, y: robot.y });
    return { robot: nextRobot, stopped: false, message: "" };
  }

  if (command === "useItem") {
    const delta = DELTAS[robot.direction];
    const targetX = robot.x + delta.x;
    const targetY = robot.y + delta.y;
    const lock = world.locks.find((candidate) =>
      candidate.x === targetX && candidate.y === targetY
      && !nextRobot.openLocks.includes(candidate.id));
    if (!lock) return stop(nextRobot, "Face a locked square to use a key.");

    const keyIndex = nextRobot.inventory.findIndex((item) =>
      item.type === "key" && item.keyId === lock.keyId);
    if (keyIndex === -1) {
      return stop(nextRobot, "The robot does not have the matching key.");
    }

    nextRobot.inventory.splice(keyIndex, 1);
    nextRobot.openLocks.push(lock.id);
    return { robot: nextRobot, stopped: false, message: "The lock opened. Move forward to continue." };
  }

  throw new Error(`Unknown robot command: ${command}`);
}
