type StorageSafetyProps = {
  isKept: boolean;
};

const StorageSafety = ({ isKept }: StorageSafetyProps) => (
  <p className="home__storage-safety text-muted-foreground">
    {isKept
      ? 'Your browser keeps these projects.'
      : "Your browser may delete these projects if you don't visit for a while."}
    {!isKept &&
      isIPhoneOrIPad() &&
      ' Opening Mawimbi from the Home Screen helps.'}
    {!isKept &&
      ' To keep a copy, open a project and save a project file from the "More" menu.'}
  </p>
);

function isIPhoneOrIPad(): boolean {
  const { maxTouchPoints, userAgent } = navigator;
  // An iPad says that it is a Mac, but no Mac has a touch screen.
  const isIPadAsMac = /Macintosh/.test(userAgent) && maxTouchPoints > 1;
  return /iPhone|iPad|iPod/.test(userAgent) || isIPadAsMac;
}

export default StorageSafety;
