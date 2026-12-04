// What tests/courtmotion.js loads from src/: the V2 court's motion, rig and camera (no drawing, no PixiJS) and the sim.
export { runPossession, Recorder } from '@sl/sim';
export { C } from '@sl/coach';
export { Motion, RIM, HZ } from '../../src/court/motion';
export { rig, ballInHands } from '../../src/court/rig';
export { Camera } from '../../src/court/camera';
