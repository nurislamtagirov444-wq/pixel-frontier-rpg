import Phaser from 'phaser';
import { WorldModule } from '../modules/world/WorldModule';
import { PlayerModule } from '../modules/player/PlayerModule';
import { EstateModule } from '../modules/estate/EstateModule';
import { EconomyModule } from '../modules/economy/EconomyModule';
import { SocialUiModule } from '../modules/social_ui/SocialUiModule';
import { Sprint2UiModule } from '../modules/social_ui/Sprint2UiModule';
import { AudioModule } from '../modules/audio/AudioModule';
import { MusicModule } from '../modules/audio/MusicModule';
import { DungeonModule } from '../modules/dungeon/DungeonModule';
import { WeatherModule } from '../modules/weather/WeatherModule';
import { IndustrialMiningModule } from '../modules/estate/IndustrialMiningModule';
import { TradeEmpireModule } from '../modules/trade/TradeEmpireModule';
import { VillageLifeModule } from '../modules/social/VillageLifeModule';
import { HeroProgressModule } from '../modules/progression/HeroProgressModule';
import { FishingModule } from '../modules/fishing/FishingModule';
import { eventBus } from '../shared/eventBus';
import { gameStore } from '../shared/gameState';

export class MainScene extends Phaser.Scene {
  private world!: WorldModule;
  private player!: PlayerModule;
  private estate!: EstateModule;
  private economy!: EconomyModule;
  private socialUi!: SocialUiModule;
  private sprint2Ui!: Sprint2UiModule;
  private audioModule!: AudioModule;
  private musicModule!: MusicModule;
  private dungeon!: DungeonModule;
  private weather!: WeatherModule;
  private industrialMining!: IndustrialMiningModule;
  private tradeEmpire!: TradeEmpireModule;
  private villageLife!: VillageLifeModule;
  private heroProgress!: HeroProgressModule;
  private fishing!: FishingModule;
  private clockAccumulator = 0;

  constructor() {
    super('MainScene');
  }

  create(): void {
    this.audioModule = new AudioModule();
    this.musicModule = new MusicModule();
    this.economy = new EconomyModule();
    this.world = new WorldModule(this);
    this.player = new PlayerModule(this, this.audioModule);
    this.estate = new EstateModule(this);
    this.dungeon = new DungeonModule(this);
    this.weather = new WeatherModule(this);
    this.industrialMining = new IndustrialMiningModule();
    this.tradeEmpire = new TradeEmpireModule();
    this.villageLife = new VillageLifeModule();
    this.heroProgress = new HeroProgressModule();
    this.fishing = new FishingModule();

    this.socialUi = new SocialUiModule(this, this.economy, this.audioModule, this.player);
    this.sprint2Ui = new Sprint2UiModule(this, {
      dungeon: this.dungeon,
      weather: this.weather,
      mining: this.industrialMining,
      trade: this.tradeEmpire,
      village: this.villageLife,
      progress: this.heroProgress,
      fishing: this.fishing,
      music: this.musicModule,
    });

    this.audioModule.create();
    this.musicModule.create();
    this.economy.create();
    this.world.create();
    this.player.create(this.world.collisionLayer);
    this.estate.create();
    this.weather.create();
    this.industrialMining.create();
    this.tradeEmpire.create();
    this.villageLife.create();
    this.heroProgress.create();
    this.fishing.create();
    this.socialUi.create();
    this.sprint2Ui.create();

    const offDungeonInteract = eventBus.on('player:interact', ({ tileX, tileY }) => {
      if (this.dungeon.isActive()) {
        this.dungeon.attackAt(tileX, tileY);
      }
    });

    // Применить стартовое освещение и часы на 08:00
    eventBus.emit('time:tick', { time: { ...gameStore.get().time } });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      offDungeonInteract();
      this.dungeon.exit();
      this.weather.destroy();
      this.industrialMining.destroy();
      this.tradeEmpire.destroy();
      this.villageLife.destroy();
      this.heroProgress.destroy();
      this.fishing.destroy();
      this.musicModule.destroy();
      this.audioModule.destroy();
    });
  }

  update(_time: number, delta: number): void {
    this.player.update();
    this.weather.update(delta);
    if (this.dungeon.isActive()) {
      this.dungeon.update(delta, this.player.sprite.x, this.player.sprite.y);
    }

    // 10 игровых минут каждые 1.5 реальные секунды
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
      eventBus.emit('time:tick', { time: { ...current } });
      if (triggeredNewDay) {
        eventBus.emit('time:newDay', { day: current.day });
        gameStore.save();
      }
    }
  }
}
