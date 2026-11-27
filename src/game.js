const DIRECTIONS = ["north", "east", "south", "west"];
const DELTAS = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 }
};

export function createRobotState(world) {
  return { ...world.start };
}

export function isAtGoal(robot, goal) {
  return robot.x === goal.x && robot.y === goal.y;
}

export function executeCommand(robot, command, world) {
  const nextRobot = { ...robot };

  if (command === "turnLeft" || command === "turnRight") {
    const turn = command === "turnLeft" ? -1 : 1;
    const directionIndex = DIRECTIONS.indexOf(robot.direction);
    nextRobot.direction = DIRECTIONS[(directionIndex + turn + DIRECTIONS.length) % DIRECTIONS.length];
    return { robot: nextRobot, blocked: false };
  }

  if (command !== "forward") {
    throw new Error(`Unknown robot command: ${command}`);
  }

  const delta = DELTAS[robot.direction];
  const nextX = robot.x + delta.x;
  const nextY = robot.y + delta.y;
  const isOutsideWorld = nextX < 0 || nextX >= world.width || nextY < 0 || nextY >= world.height;
  const hitsWall = world.walls.some((wall) => wall.x === nextX && wall.y === nextY);

  if (isOutsideWorld || hitsWall) {
    return { robot: nextRobot, blocked: true };
  }

  nextRobot.x = nextX;
  nextRobot.y = nextY;
  return { robot: nextRobot, blocked: false };
}
