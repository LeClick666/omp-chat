import React, { ReactNode } from "react";
import styles from "./BGGradeint.module.scss";

interface BGGradeintProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: ReactNode;
  showRadialGradient?: boolean;
}

export const BGGradeint = ({
  className,
  children,
  showRadialGradient = true,
  ...props
}: BGGradeintProps) => {
  return (
    <main>
      <div
        className={`${styles.container} ${className || ""}`}
        {...props}
      >
        <div 
          className={styles.backgroundContainer}
          style={
            {
              "--aurora":
                "repeating-linear-gradient(100deg,#3b82f6_10%,#a5b4fc_15%,#93c5fd_20%,#ddd6fe_25%,#60a5fa_30%)",
              "--dark-gradient":
                "repeating-linear-gradient(100deg,#000_0%,#000_7%,transparent_10%,transparent_12%,#000_16%)",
              "--white-gradient":
                "repeating-linear-gradient(100deg,#fff_0%,#fff_7%,transparent_10%,transparent_12%,#fff_16%)",
              "--blue-300": "#93c5fd",
              "--blue-400": "#60a5fa",
              "--blue-500": "#3b82f6",
              "--indigo-300": "#a5b4fc",
              "--violet-200": "#ddd6fe",
              "--black": "#000",
              "--white": "#fff",
              "--transparent": "transparent",
            } as React.CSSProperties
          }
        >
          <div
            className={`${styles.auroraEffect} ${showRadialGradient ? styles.auroraEffectWithRadial : ""}`}
          ></div>
        </div>
        {children}
      </div>
    </main>
  );
};
