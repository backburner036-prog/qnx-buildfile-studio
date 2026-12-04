import minimalBuild from '../../samples/minimal.build?raw';
import networkingBuild from '../../samples/networking.build?raw';
import scriptDemoBuild from '../../samples/script-demo.build?raw';
import driverBuild from '../../samples/driver.build?raw';

interface TemplatePickerProps {
  onSelect: (source: string) => void;
}

export interface Template {
  name: string;
  description: string;
  source: string;
}

export const TEMPLATES: Template[] = [
  {
    name: 'Minimal boot',
    description: 'Smallest bootable image: boot + init script + shell.',
    source: minimalBuild,
  },
  {
    name: 'Boot + networking',
    description: 'Minimal boot plus the io-pkt stack and DHCP.',
    source: networkingBuild,
  },
  {
    name: 'Script demo',
    description: 'Inline init script plus an inline shell script file.',
    source: scriptDemoBuild,
  },
  {
    name: 'Driver example',
    description:
      'Boot plus a network driver (devnp-e1000.so) started by io-pkt.',
    source: driverBuild,
  },
];

export function TemplatePicker({ onSelect }: TemplatePickerProps) {
  return (
    <div>
      <span>Templates: </span>
      {TEMPLATES.map((template) => (
        <button
          key={template.name}
          type="button"
          title={template.description}
          onClick={() => onSelect(template.source)}
        >
          {template.name}
        </button>
      ))}
    </div>
  );
}
