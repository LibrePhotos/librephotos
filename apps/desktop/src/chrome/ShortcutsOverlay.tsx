import { MOD_KEY } from "../platform";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { shortcutSections, type ShortcutSection } from "./viewerKeys";

function Section({ section }: { section: ShortcutSection }) {
  return (
    <section className="shortcuts-section">
      <h3 className="shortcuts-title">{section.title}</h3>
      <table className="shortcuts-table">
        <tbody>
          {section.rows.map(row => (
            <tr key={row.label}>
              <td>{row.label}</td>
              <td className="shortcuts-keys">
                {row.keys.map((combo, i) => (
                  <span key={combo.join("+")} className="shortcuts-combo">
                    {i > 0 && <span className="shortcuts-or">or</span>}
                    {combo.map(key => (
                      <kbd key={key} className="kbd">
                        {key}
                      </kbd>
                    ))}
                  </span>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function ShortcutsOverlay({ onClose }: { onClose(): void }) {
  const sections = shortcutSections(MOD_KEY);
  return (
    <Modal
      title="Keyboard shortcuts"
      width={760}
      onClose={onClose}
      actions={
        <Button variant="filled" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="shortcuts" data-testid="shortcuts">
        {[0, 1].map(column => (
          <div key={column}>
            {sections
              .filter((_, i) => i % 2 === column)
              .map(section => (
                <Section key={section.title} section={section} />
              ))}
          </div>
        ))}
      </div>
    </Modal>
  );
}
