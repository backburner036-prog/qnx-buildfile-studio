import minimalBuild from '../../samples/minimal.build?raw';
import networkingBuild from '../../samples/networking.build?raw';
import scriptDemoBuild from '../../samples/script-demo.build?raw';

interface TemplatePickerProps {
  onSelect: (source: string) => void;
}

const TEMPLATES = [
  { name: 'Minimal boot', source: minimalBuild },
  { name: 'Boot + networking', source: networkingBuild },
  { name: 'Script demo', source: scriptDemoBuild },
];

export function TemplatePicker({ onSelect }: TemplatePickerProps) {
  return (
    <div>
      <span>Templates: </span>
      {TEMPLATES.map((template) => (
        <button
          key={template.name}
          type="button"
          onClick={() => onSelect(template.source)}
        >
          {template.name}
        </button>
      ))}
    </div>
  );
}
