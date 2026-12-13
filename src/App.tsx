import { GameBoard } from './components/GameBoard';
import { useGameStore } from './store/gameStore';
import type { Theme } from './logic/types';
import styles from './App.module.css';

function App() {
  const theme = useGameStore((state) => state.settings.theme);
  const updateSettings = useGameStore((state) => state.updateSettings);

  const setTheme = (next: Theme) => updateSettings({ theme: next });

  const getThemeClass = () => {
    switch (theme) {
      case 'green': return styles.themeGreen;
      case 'dark': return styles.themeDark;
      case 'blue': return styles.themeBlue;
      default: return styles.themeGreen;
    }
  };

  return (
    <div className={`${styles.app} ${getThemeClass()}`}>
      <GameBoard />

      <div className={styles.themeSelector} role="group" aria-label="Table Theme">
        <button
          type="button"
          className={`${styles.themeBtn} ${theme === 'green' ? styles.themeBtnActive : ''}`}
          style={{ backgroundColor: '#00796b' }}
          onClick={() => setTheme('green')}
          title="Classic Green"
          aria-label="Classic Green"
          aria-pressed={theme === 'green'}
        />
        <button
          type="button"
          className={`${styles.themeBtn} ${theme === 'dark' ? styles.themeBtnActive : ''}`}
          style={{ backgroundColor: '#121212' }}
          onClick={() => setTheme('dark')}
          title="Modern Dark"
          aria-label="Modern Dark"
          aria-pressed={theme === 'dark'}
        />
        <button
          type="button"
          className={`${styles.themeBtn} ${theme === 'blue' ? styles.themeBtnActive : ''}`}
          style={{ backgroundColor: '#0277bd' }}
          onClick={() => setTheme('blue')}
          title="Ocean Blue"
          aria-label="Ocean Blue"
          aria-pressed={theme === 'blue'}
        />
      </div>
    </div>
  );
}

export default App;
