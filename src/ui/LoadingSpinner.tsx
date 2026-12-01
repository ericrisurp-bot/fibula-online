type Props = {
  size?: number;
  label?: string;
  className?: string;
};

export default function LoadingSpinner({ size = 32, label = 'Carregando', className = '' }: Props) {
  return (
    <span
      className={`fibula-loading-spinner${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size }}
      role="status"
      aria-label={label}
    />
  );
}
