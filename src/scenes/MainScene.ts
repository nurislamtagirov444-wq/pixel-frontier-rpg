import Phaser from 'phaser';
import { WorldModule } from '../modules/world/WorldModule';
import { PlayerModule } from '../modules/player/PlayerModule';
import { EstateModule } from '../modules/estate/EstateModule';
import { EconomyModule } from '../modules/economy/EconomyModule';
import { SocialUiModule } from '../modules/social_ui/SocialUiModule';
import { eventBus } from '../shared/eventBus';
import { gameStore } from '../shared/gameState';

export class MainScene extends Phaser.Scene {
  private world!: WorldModule;
  private player!: PlayerModule;
  private estate!: EstateModule;
  private economy!: EconomyModule;
  private socialUi!: SocialUiModule;
  private clockAccumulator = 0;

  constructor() {
    super('MainScene');
  }

  create(): void {
    this.world = new WorldModule(this);
    this.player = new PlayerModule(this);
    this.estate = new EstateModule(this);
    this.economy = new EconomyModule();
    this.socialUi = new SocialUiModule(this);

    this.world.create();
    this.player.create(this.world.collisionLayer);
    this.estate.create();
    this.economy.create();
    this.socialUi.create();
  }

  update(_time: number, delta: number): void {
    this.player.update();

    // 1 game minute every 1.5 real seconds
    this.clockAccumulator += delta;
    if (this.clockAccumulator >= 1500) {
      this.clockAccumulator -= 1500;
      let triggeredNewDay = false;
      gameStore.update((s) => {
        s.time.minute += 10;
        if (s.time.minute >= 60) {
          s.time.minute = 0;
          s.time.hour += 1;
        }
        if (s.time.hour >= 24) {
          s.time.hour = 6;
          s.time.day += 1;
          s.player.energy = s.player.maxEnergy;
          triggeredNewDay = true;
        }
      });
      const current = gameStore.get().time;
      eventBus.emit('time:tick', { time: current });
      if (triggeredNewDay) {
        eventBus.emit('time:newDay', { day: current.day });
        gameStore.save();
      }
    }
  }
}
